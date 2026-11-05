package main

import (
	"context"
	"encoding/base64"
	"encoding/binary"
	"flag"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
	"unicode/utf16"
)

func quotePS(value string) string { return "'" + strings.ReplaceAll(value, "'", "''") + "'" }
func powershell(script string) error {
	units := utf16.Encode([]rune("$ErrorActionPreference='Stop';" + script))
	data := make([]byte, len(units)*2)
	for i, unit := range units {
		binary.LittleEndian.PutUint16(data[i*2:], unit)
	}
	cmd := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", base64.StdEncoding.EncodeToString(data))
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	return cmd.Run()
}

func verify(folder string, imports bool, log io.Writer) error {
	engine := filepath.Join(folder, "engine")
	args := []string{"-I", "-X", "utf8", filepath.Join(engine, "verify_offline.py"), "--root", engine}
	if imports {
		args = append(args, "--imports")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, filepath.Join(engine, "python", "python.exe"), args...)
	cmd.Dir = folder
	cmd.Env = append(os.Environ(), "PYTHONUTF8=1", "PYTHONUNBUFFERED=1", "HF_HUB_OFFLINE=1", "TRANSFORMERS_OFFLINE=1", "OMP_NUM_THREADS=4")
	cmd.Stdout = log
	cmd.Stderr = log
	return cmd.Run()
}

func install(noLaunch bool) (result error) {
	if runtime.GOOS != "windows" || runtime.GOARCH != "amd64" {
		return fmt.Errorf("此安装包适用于 Windows 10/11 64 位")
	}
	base := os.Getenv("LOCALAPPDATA")
	if base == "" {
		return fmt.Errorf("无法定位 LOCALAPPDATA")
	}
	base = filepath.Join(base, "Programs", "DevBench")
	if err := os.MkdirAll(base, 0700); err != nil {
		return err
	}
	log, err := os.Create(filepath.Join(base, "install.log"))
	if err != nil {
		return err
	}
	defer func() {
		if result != nil {
			fmt.Fprintln(log, "安装未完成：", result)
		}
		_ = log.Close()
	}()
	output := io.MultiWriter(os.Stdout, log)
	executable, err := os.Executable()
	if err != nil {
		return err
	}
	file, err := os.Open(executable)
	if err != nil {
		return err
	}
	defer file.Close()
	fmt.Fprintln(output, "[1/4] 正在校验离线安装包（无需网络）…")
	section, digest, err := payload(file)
	if err != nil {
		return err
	}
	defer section.Close()
	stage, err := os.MkdirTemp(base, ".install-")
	if err != nil {
		return err
	}
	defer func() {
		if stage != "" {
			_ = os.RemoveAll(stage)
		}
	}()
	fmt.Fprintln(output, "[2/4] 正在解压 Python、CPU 依赖与识别模型…")
	last := -10
	metadata, err := extract(section, section.Size(), stage, func(done, total int64) {
		percent := int(done * 100 / total)
		if percent >= last+10 {
			fmt.Fprintf(output, "  %d%%\n", percent)
			last = percent
		}
	})
	if err != nil {
		return err
	}
	fmt.Fprintln(output, "[3/4] 正在检查运行库与离线 PDF 转换，首次检查可能需要几分钟…")
	if err = verify(stage, true, output); err != nil {
		fmt.Fprintln(output, "运行环境检查失败，尝试安装随包携带的 Microsoft VC++ 运行库。Windows 可能请求管理员授权。")
		redist := filepath.Join(stage, "prerequisites", "VC_redist.x64.exe")
		script := "$p=Start-Process -FilePath " + quotePS(redist) + " -ArgumentList '/install','/passive','/norestart' -Verb RunAs -Wait -PassThru; if($p.ExitCode -notin @(0,1638,3010)){throw ('VC++ exit '+$p.ExitCode)}"
		if err = powershell(script); err != nil {
			return fmt.Errorf("VC++ 运行库安装未完成：%w", err)
		}
		if err = verify(stage, true, output); err != nil {
			return fmt.Errorf("Python 运行环境检查失败：%w", err)
		}
	}
	if err = verify(stage, false, output); err != nil {
		return fmt.Errorf("离线转换自检失败：%w。完整日志：%s", err, log.Name())
	}
	final := filepath.Join(base, metadata.Version+"-offline-"+digest[:12])
	if _, err = os.Stat(final); !os.IsNotExist(err) {
		final += "-" + time.Now().Format("20060102150405")
	}
	if err = os.Rename(stage, final); err != nil {
		return err
	}
	stage = ""
	fmt.Fprintln(output, "[4/4] 正在创建桌面、开始菜单快捷方式与卸载入口…")
	if err = shortcuts(final, metadata.Version); err != nil {
		return fmt.Errorf("文件和自检已完成，可直接运行 %s；快捷方式创建失败：%w", filepath.Join(final, "DevBench.exe"), err)
	}
	fmt.Fprintf(output, "安装完成：%s\n安装和转换均可断网使用。\n", final)
	if !noLaunch {
		cmd := exec.Command(filepath.Join(final, "DevBench.exe"))
		cmd.Dir = final
		if err = cmd.Start(); err != nil {
			return err
		}
		_ = cmd.Process.Release()
	}
	return nil
}

func shortcuts(folder, version string) error {
	// Each installation gets its own uninstall entry. An older uninstaller only
	// removes shared shortcuts when they still point at that older installation.
	id := filepath.Base(folder)
	linkScript := "$w=New-Object -ComObject WScript.Shell;" +
		"$desktop=[Environment]::GetFolderPath('Desktop');$menu=Join-Path ([Environment]::GetFolderPath('Programs')) 'DevBench';New-Item -ItemType Directory -Force -Path $menu|Out-Null;" +
		"foreach($p in @((Join-Path $desktop 'DevBench.lnk'),(Join-Path $menu 'DevBench.lnk'))){$s=$w.CreateShortcut($p);$s.TargetPath=" + quotePS(filepath.Join(folder, "DevBench.exe")) + ";$s.WorkingDirectory=" + quotePS(folder) + ";$s.Save()};"
	uninstall := "$ErrorActionPreference='Stop';$folder=" + quotePS(folder) + ";" +
		"$w=New-Object -ComObject WScript.Shell;$menu=Join-Path ([Environment]::GetFolderPath('Programs')) 'DevBench';" +
		"foreach($p in @((Join-Path ([Environment]::GetFolderPath('Desktop')) 'DevBench.lnk'),(Join-Path $menu 'DevBench.lnk'))){if(Test-Path -LiteralPath $p){if($w.CreateShortcut($p).TargetPath -eq (Join-Path $folder 'DevBench.exe')){Remove-Item -LiteralPath $p}}};" +
		"Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($folder+'\\',[StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue };" +
		"Remove-Item -LiteralPath $folder -Recurse -Force;Remove-Item -LiteralPath " + quotePS("HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\DevBench-"+id) + " -ErrorAction SilentlyContinue;"
	uninstallPath := filepath.Join(folder, "uninstall.ps1")
	if err := os.WriteFile(uninstallPath, append([]byte{0xef, 0xbb, 0xbf}, []byte(uninstall)...), 0600); err != nil {
		return err
	}
	command := `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "` + uninstallPath + `"`
	registry := "$k=" + quotePS("HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\DevBench-"+id) + ";New-Item -Path $k -Force|Out-Null;" +
		"New-ItemProperty -Path $k -Name DisplayName -Value 'DevBench (完全离线版)' -Force|Out-Null;" +
		"New-ItemProperty -Path $k -Name DisplayVersion -Value " + quotePS(version) + " -Force|Out-Null;" +
		"New-ItemProperty -Path $k -Name InstallLocation -Value " + quotePS(folder) + " -Force|Out-Null;" +
		"New-ItemProperty -Path $k -Name UninstallString -Value " + quotePS(command) + " -Force|Out-Null;"
	return powershell(linkScript + registry)
}

func main() {
	configureConsole()
	noLaunch := flag.Bool("no-launch", false, "Install without launching DevBench")
	unattended := flag.Bool("unattended", false, "Do not pause after an error")
	flag.Parse()
	fmt.Println("DevBench Windows 完全离线安装程序")
	if err := install(*noLaunch); err != nil {
		fmt.Fprintln(os.Stderr, "安装未完成：", err)
		if !*unattended {
			fmt.Println("按 Enter 关闭窗口。日志位于 %LOCALAPPDATA%\\Programs\\DevBench\\install.log")
			_, _ = fmt.Scanln()
		}
		os.Exit(1)
	}
}
