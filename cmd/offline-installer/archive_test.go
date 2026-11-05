package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"testing"
)

func testArchive(t *testing.T, path, contents string, corrupt bool, symlink bool) []byte {
	t.Helper()
	var data bytes.Buffer
	z := zip.NewWriter(&data)
	digest := sha256.Sum256([]byte(contents))
	metadata := manifest{Version: "1.9.1", Files: []manifestEntry{{path, int64(len(contents)), hex.EncodeToString(digest[:])}}}
	if corrupt {
		metadata.Files[0].SHA256 = hex.EncodeToString(make([]byte, 32))
	}
	index, _ := z.Create("manifest.json")
	_ = json.NewEncoder(index).Encode(metadata)
	header := &zip.FileHeader{Name: path, Method: zip.Deflate}
	header.SetMode(0600)
	if symlink {
		header.SetMode(os.ModeSymlink | 0600)
	}
	f, _ := z.CreateHeader(header)
	_, _ = f.Write([]byte(contents))
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	return data.Bytes()
}

func TestExtractChecksContentAndBlocksWindowsPathAliases(t *testing.T) {
	good := testArchive(t, "engine/models/test.txt", "a local model", false, false)
	root := t.TempDir()
	if _, err := extract(bytes.NewReader(good), int64(len(good)), root, nil); err != nil {
		t.Fatal(err)
	}
	if data, err := os.ReadFile(filepath.Join(root, "engine", "models", "test.txt")); err != nil || string(data) != "a local model" {
		t.Fatal("extraction failed")
	}
	for _, path := range []string{"../escaped.txt", "/absolute.txt", "C:/escape.txt", "..\\escape.txt", "NUL.txt", "dir/CON", "dir/file. ", "dir//file", "dir/../file"} {
		t.Run(path, func(t *testing.T) {
			bad := testArchive(t, path, "x", false, false)
			if _, err := extract(bytes.NewReader(bad), int64(len(bad)), t.TempDir(), nil); err == nil {
				t.Fatal("unsafe path accepted")
			}
		})
	}
	for _, flags := range [][2]bool{{true, false}, {false, true}} {
		bad := testArchive(t, "file.txt", "x", flags[0], flags[1])
		if _, err := extract(bytes.NewReader(bad), int64(len(bad)), t.TempDir(), nil); err == nil {
			t.Fatal("corrupt content or symlink accepted")
		}
	}
}

func TestPayloadVerifiesFooterAndAllBytes(t *testing.T) {
	data := testArchive(t, "engine/file.txt", "payload", false, false)
	footer := make([]byte, footerSize)
	copy(footer, footerMagic)
	binary.LittleEndian.PutUint64(footer[8:16], 4)
	binary.LittleEndian.PutUint64(footer[16:24], uint64(len(data)))
	digest := sha256.Sum256(data)
	copy(footer[24:], digest[:])
	file, err := os.CreateTemp(t.TempDir(), "setup-*.exe")
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	_, _ = file.Write(append(append([]byte("stub"), data...), footer...))
	section, _, err := payload(file)
	if err != nil {
		t.Fatal(err)
	}
	defer section.Close()
	if _, err = extract(section, section.Size(), t.TempDir(), nil); err != nil {
		t.Fatal(err)
	}
	_, _ = file.WriteAt([]byte{0xff}, 10)
	if _, _, err = payload(file); err == nil {
		t.Fatal("tampered installer accepted")
	}
}

func TestBuiltInstaller(t *testing.T) {
	path := os.Getenv("DEVBENCH_TEST_INSTALLER")
	if path == "" {
		t.Skip("set DEVBENCH_TEST_INSTALLER to verify a complete release artifact")
	}
	file, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	section, digest, err := payload(file)
	if err != nil {
		t.Fatal(err)
	}
	defer section.Close()
	metadata, err := extract(section, section.Size(), t.TempDir(), nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("Verified payload %s and extracted %d files for %s", digest, len(metadata.Files), metadata.Version)
}

func TestExternalPayloadRequiresCompleteMatchingDataFile(t *testing.T) {
	data := testArchive(t, "engine/model.txt", "local model", false, false)
	footer := make([]byte, footerSize)
	copy(footer, externalFooterMagic)
	binary.LittleEndian.PutUint64(footer[16:24], uint64(len(data)))
	digest := sha256.Sum256(data)
	copy(footer[24:], digest[:])
	root := t.TempDir()
	setup := filepath.Join(root, "setup.exe")
	if err := os.WriteFile(setup, append([]byte("stub"), footer...), 0600); err != nil {
		t.Fatal(err)
	}
	file, err := os.Open(setup)
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	if _, _, err := payload(file); err == nil {
		t.Fatal("missing external data accepted")
	}
	dataPath := filepath.Join(root, "setup.data")
	if err := os.WriteFile(dataPath, data, 0600); err != nil {
		t.Fatal(err)
	}
	reader, _, err := payload(file)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := extract(reader, reader.Size(), t.TempDir(), nil); err != nil {
		t.Fatal(err)
	}
	_ = reader.Close()
	for _, changed := range [][]byte{data[:len(data)-1], append([]byte{0xff}, data[1:]...)} {
		if err := os.WriteFile(dataPath, changed, 0600); err != nil {
			t.Fatal(err)
		}
		if _, _, err := payload(file); err == nil {
			t.Fatal("truncated or tampered external data accepted")
		}
	}
}

func TestDVDPartsReadAcrossBoundariesAndRejectMissingOrCorruptVolumes(t *testing.T) {
	data := testArchive(t, "engine/model.txt", "a model spanning DVD data files", false, false)
	footer := make([]byte, footerSize)
	copy(footer, externalFooterMagic)
	binary.LittleEndian.PutUint64(footer[16:24], uint64(len(data)))
	digest := sha256.Sum256(data)
	copy(footer[24:], digest[:])
	root := t.TempDir()
	setup := filepath.Join(root, "setup.exe")
	if err := os.WriteFile(setup, append([]byte("stub"), footer...), 0600); err != nil {
		t.Fatal(err)
	}
	file, err := os.Open(setup)
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	boundary := len(data) / 2
	part1 := filepath.Join(root, "setup.data.001")
	part2 := filepath.Join(root, "setup.data.002")
	if err := os.WriteFile(part1, data[:boundary], 0600); err != nil {
		t.Fatal(err)
	}
	if _, _, err := payload(file); err == nil {
		t.Fatal("missing DVD 2 accepted")
	}
	if err := os.WriteFile(part2, data[boundary:], 0600); err != nil {
		t.Fatal(err)
	}
	reader, _, err := payload(file)
	if err != nil {
		t.Fatal(err)
	}
	buffer := make([]byte, 23)
	if _, err := reader.ReadAt(buffer, int64(boundary-11)); err != nil || !bytes.Equal(buffer, data[boundary-11:boundary+12]) {
		t.Fatalf("cross-volume read: %x %v", buffer, err)
	}
	if n, err := reader.ReadAt(buffer, int64(len(data)-5)); n != 5 || err != io.EOF {
		t.Fatalf("end-of-payload read: %d %v", n, err)
	}
	if _, err := extract(reader, reader.Size(), t.TempDir(), nil); err != nil {
		t.Fatal(err)
	}
	_ = reader.Close()
	changed := append([]byte(nil), data[boundary:]...)
	changed[0] ^= 0xff
	if err := os.WriteFile(part2, changed, 0600); err != nil {
		t.Fatal(err)
	}
	if _, _, err := payload(file); err == nil {
		t.Fatal("corrupt DVD 2 accepted")
	}
	if err := os.WriteFile(part2, data[boundary:len(data)-1], 0600); err != nil {
		t.Fatal(err)
	}
	if _, _, err := payload(file); err == nil {
		t.Fatal("truncated DVD 2 accepted")
	}
}
