package main

import (
	"archive/zip"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

const footerMagic = "DBOFF001"
const externalFooterMagic = "DBOFF002"
const footerSize = 56

type payloadReader struct {
	*io.SectionReader
	external []*os.File
}

func (reader *payloadReader) Close() error {
	var first error
	for _, file := range reader.external {
		if err := file.Close(); first == nil {
			first = err
		}
	}
	reader.external = nil
	return first
}

// ZIP64 reads its directory and file contents at arbitrary offsets. Expose
// consecutive DVD-sized files as one ReaderAt without joining them on disk.
type multipartReaderAt struct {
	files []*os.File
	sizes []int64
}

func (reader *multipartReaderAt) ReadAt(buffer []byte, offset int64) (int, error) {
	if offset < 0 {
		return 0, errors.New("negative payload offset")
	}
	if len(buffer) == 0 {
		return 0, nil
	}
	complete := 0
	for index, file := range reader.files {
		size := reader.sizes[index]
		if offset >= size {
			offset -= size
			continue
		}
		chunk := buffer[complete:]
		if int64(len(chunk)) > size-offset {
			chunk = chunk[:size-offset]
		}
		count, err := file.ReadAt(chunk, offset)
		complete += count
		if err != nil && !(err == io.EOF && count == len(chunk)) {
			return complete, err
		}
		if count != len(chunk) {
			return complete, io.ErrUnexpectedEOF
		}
		if complete == len(buffer) {
			return complete, nil
		}
		offset = 0
	}
	return complete, io.EOF
}

func externalPayload(reader *payloadReader, dataPath string, size int64) (io.ReaderAt, error) {
	file, err := os.Open(dataPath)
	if err == nil {
		reader.external = append(reader.external, file)
		info, err := file.Stat()
		if err != nil || !info.Mode().IsRegular() || info.Size() != size {
			return nil, errors.New("安装数据文件长度不正确，请完整复制安装文件夹")
		}
		return file, nil
	}
	if !os.IsNotExist(err) {
		return nil, err
	}
	parts := &multipartReaderAt{}
	var complete int64
	for number := 1; complete < size && number <= 99; number++ {
		partPath := fmt.Sprintf("%s.%03d", dataPath, number)
		part, err := os.Open(partPath)
		if err != nil {
			return nil, fmt.Errorf("缺少安装数据 %s。请将两张光盘的 OfflineSetup 文件夹内容复制到同一个硬盘文件夹后安装：%w", filepath.Base(partPath), err)
		}
		reader.external = append(reader.external, part)
		info, err := part.Stat()
		if err != nil || !info.Mode().IsRegular() || info.Size() <= 0 || info.Size() > size-complete {
			return nil, fmt.Errorf("安装数据分卷长度不正确：%s", filepath.Base(partPath))
		}
		parts.files = append(parts.files, part)
		parts.sizes = append(parts.sizes, info.Size())
		complete += info.Size()
	}
	if complete != size {
		return nil, errors.New("安装数据分卷不完整")
	}
	return parts, nil
}

type manifestEntry struct {
	Path   string `json:"path"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
}
type manifest struct {
	Version string          `json:"version"`
	Files   []manifestEntry `json:"files"`
}

func safeName(name string) bool {
	if name == "" || strings.ContainsAny(name, "\\:\x00") || strings.HasPrefix(name, "/") {
		return false
	}
	for _, part := range strings.Split(name, "/") {
		if part == "" || part == "." || part == ".." || strings.TrimRight(part, " .") != part {
			return false
		}
		base := strings.ToUpper(strings.SplitN(part, ".", 2)[0])
		if base == "CON" || base == "PRN" || base == "AUX" || base == "NUL" {
			return false
		}
		if len(base) == 4 && (strings.HasPrefix(base, "COM") || strings.HasPrefix(base, "LPT")) && base[3] >= '1' && base[3] <= '9' {
			return false
		}
	}
	return true
}

func payload(file *os.File) (*payloadReader, string, error) {
	info, err := file.Stat()
	if err != nil {
		return nil, "", err
	}
	if info.Size() < footerSize {
		return nil, "", errors.New("安装包不完整")
	}
	footer := make([]byte, footerSize)
	if _, err = file.ReadAt(footer, info.Size()-footerSize); err != nil {
		return nil, "", err
	}
	magic := string(footer[:8])
	if magic != footerMagic && magic != externalFooterMagic {
		return nil, "", errors.New("找不到离线安装数据")
	}
	offset, size := binary.LittleEndian.Uint64(footer[8:16]), binary.LittleEndian.Uint64(footer[16:24])
	reader := &payloadReader{}
	if magic == externalFooterMagic {
		if offset != 0 || size == 0 || size > 16<<30 {
			return nil, "", errors.New("外部安装数据长度无效")
		}
		dataPath := strings.TrimSuffix(file.Name(), filepath.Ext(file.Name())) + ".data"
		data, err := externalPayload(reader, dataPath, int64(size))
		if err != nil {
			_ = reader.Close()
			return nil, "", err
		}
		reader.SectionReader = io.NewSectionReader(data, 0, int64(size))
	} else if offset > uint64(info.Size()-footerSize) || size != uint64(info.Size()-footerSize)-offset {
		return nil, "", errors.New("安装数据长度不正确")
	} else {
		reader.SectionReader = io.NewSectionReader(file, int64(offset), int64(size))
	}
	hash := sha256.New()
	if _, err = io.Copy(hash, reader); err != nil {
		_ = reader.Close()
		return nil, "", err
	}
	digest := hex.EncodeToString(hash.Sum(nil))
	if digest != hex.EncodeToString(footer[24:]) {
		_ = reader.Close()
		return nil, "", errors.New("安装包 SHA-256 校验失败，请重新复制完整文件")
	}
	_, err = reader.Seek(0, io.SeekStart)
	return reader, digest, err
}

func extract(reader io.ReaderAt, size int64, target string, progress func(int64, int64)) (*manifest, error) {
	archive, err := zip.NewReader(reader, size)
	if err != nil {
		return nil, err
	}
	index, err := archive.Open("manifest.json")
	if err != nil {
		return nil, err
	}
	data, err := io.ReadAll(io.LimitReader(index, 16<<20))
	index.Close()
	if err != nil {
		return nil, err
	}
	var metadata manifest
	if err = json.Unmarshal(data, &metadata); err != nil {
		return nil, err
	}
	if metadata.Version == "" || !safeName(metadata.Version) || strings.Contains(metadata.Version, "/") || len(metadata.Files) == 0 || len(metadata.Files)+1 != len(archive.File) {
		return nil, errors.New("安装清单无效")
	}
	expected, seen := map[string]manifestEntry{}, map[string]bool{}
	var total, complete int64
	for _, entry := range metadata.Files {
		key := strings.ToLower(entry.Path)
		if !safeName(entry.Path) || key == "manifest.json" || expected[key].Path != "" || entry.Size < 0 || entry.Size > 8<<30 || len(entry.SHA256) != 64 {
			return nil, fmt.Errorf("安装清单路径或大小无效：%s", entry.Path)
		}
		expected[key] = entry
		total += entry.Size
	}
	if total > 16<<30 {
		return nil, errors.New("安装数据过大")
	}
	for _, item := range archive.File {
		key := strings.ToLower(item.Name)
		if !safeName(item.Name) || seen[key] || !item.Mode().IsRegular() {
			return nil, fmt.Errorf("安装包路径无效：%s", item.Name)
		}
		seen[key] = true
		if item.Name == "manifest.json" {
			continue
		}
		entry, exists := expected[key]
		if !exists || entry.Path != item.Name || uint64(entry.Size) != item.UncompressedSize64 {
			return nil, fmt.Errorf("安装内容不匹配：%s", item.Name)
		}
		path := filepath.Join(target, filepath.FromSlash(item.Name))
		if err = os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			return nil, err
		}
		input, err := item.Open()
		if err != nil {
			return nil, err
		}
		output, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
		if err != nil {
			input.Close()
			return nil, err
		}
		hash := sha256.New()
		count, copyErr := io.Copy(io.MultiWriter(output, hash), io.LimitReader(input, entry.Size+1))
		input.Close()
		closeErr := output.Close()
		if copyErr != nil {
			return nil, copyErr
		}
		if closeErr != nil {
			return nil, closeErr
		}
		if count != entry.Size || hex.EncodeToString(hash.Sum(nil)) != entry.SHA256 {
			return nil, fmt.Errorf("文件校验失败：%s", item.Name)
		}
		complete += count
		if progress != nil {
			progress(complete, total)
		}
	}
	return &metadata, nil
}
