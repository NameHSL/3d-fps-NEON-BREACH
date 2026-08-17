@echo off
rem NEON BREACH 3D - 无头浏览器冒烟截图（在沙箱外的桌面环境运行，双击即可）
rem 产物: docs\smoke.png （主菜单 + 3D 场景背景，验证 WebGL 渲染正常）
setlocal
set "EDGE=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=C:\Program Files\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=C:\Program Files\Google\Chrome\Application\chrome.exe"
if not exist "%EDGE%" (
  echo [ERROR] 未找到 Edge/Chrome，请手动修改本脚本中的浏览器路径
  pause
  exit /b 1
)
echo 使用浏览器: %EDGE%
"%EDGE%" --headless=new --disable-gpu --enable-unsafe-swiftshader --window-size=1280,720 --virtual-time-budget=4000 --screenshot="%~dp0docs\smoke.png" "file:///%~dp0index.html"
if exist "%~dp0docs\smoke.png" (
  echo [OK] 截图已生成: docs\smoke.png
) else (
  echo [FAIL] 截图未生成，请检查浏览器是否支持 --headless=new
)
pause
