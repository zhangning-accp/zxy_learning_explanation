@echo off
chcp 65001 >nul
cd /d "%~dp0"
python -X utf8 "..\..\跨学科知识图谱\preview.py" --directory "底库"
if errorlevel 1 pause
