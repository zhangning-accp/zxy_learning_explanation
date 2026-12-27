import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import copyfile
from tempfile import TemporaryDirectory
import webbrowser

from public_data import export_data


def prepare_site(source, target):
    """预览和浏览器测试共用同一组公开文件。"""
    export_data(source / "data", target)
    for name in ("index.html", "style.css", "app.js", "study.js", "point-map.js", "filters.js", "dom.js", "sound.js", "salt.js"):
        copyfile(source / name, Path(target) / name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--directory", type=Path, default=Path(__file__).resolve().parent)
    parser.add_argument("--export", type=Path, help="仅导出公开 JSON 到指定目录的 data 子目录")
    parser.add_argument("--no-browser", action="store_true", help="打印预览地址，不自动打开浏览器")
    args = parser.parse_args()
    source = args.directory.resolve()
    if args.export:
        try:
            export_data(source / "data", args.export)
        except (ValueError, FileExistsError) as error:
            parser.error(str(error))
        print("已导出公开数据", args.export.resolve() / "data")
    else:
        # 只对外提供发布所需的静态资源和公开数据，不暴露项目的原始核对记录。
        with TemporaryDirectory() as preview:
            prepare_site(source, preview)
            handler = partial(SimpleHTTPRequestHandler, directory=preview)
            with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
                url = f"http://127.0.0.1:{server.server_port}/"
                print(f"本地预览 {url}，关闭窗口或按 Ctrl+C 结束。", flush=True)
                if not args.no_browser:
                    webbrowser.open(url)
                try:
                    server.serve_forever()
                except KeyboardInterrupt:
                    pass
