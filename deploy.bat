@echo off
chcp 65001 >nul
echo --- BAT DAU DEPLOY WEB LEN VPS (DONG BO TRUC TIEP) ---

set SERVER_IP=103.142.27.52
set SERVER_USER=root
set REMOTE_DIR=/var/www/web_dao_tao
set TEMP_DIR=%TEMP%\web_dao_tao_deploy

echo [1] Tien hanh Build code truc tiep tren may tinh...
call npm run build
if %errorlevel% neq 0 (
    echo.
    echo [LOI] Build that bai! Vui long kiem tra lai code.
    pause
    exit /b %errorlevel%
)

echo [2] Chuan bi file can thiet (Loai bo rac)...
if exist "%TEMP_DIR%" rmdir /s /q "%TEMP_DIR%"
mkdir "%TEMP_DIR%"
robocopy .next "%TEMP_DIR%\.next" /e /xd cache >nul
robocopy public "%TEMP_DIR%\public" /e >nul
robocopy prisma "%TEMP_DIR%\prisma" /e >nul
copy package.json "%TEMP_DIR%\" >nul
copy package-lock.json "%TEMP_DIR%\" >nul
copy next.config.ts "%TEMP_DIR%\" >nul
copy .env "%TEMP_DIR%\" >nul
copy *.json "%TEMP_DIR%\" >nul
copy zalo_worker.js "%TEMP_DIR%\" >nul

echo [2.1] Da bo qua buoc nen file, se upload truc tiep thu muc...

echo [3] Dang day file len VPS (Xin cho vai phut, viec khong nen file co the se lau hon mot chut)...
echo (Anh nhap mat khau neu duoc hoi lan 1)
scp -r "%TEMP_DIR%" %SERVER_USER%@%SERVER_IP%:%REMOTE_DIR%/
if %errorlevel% neq 0 (
    echo.
    echo [LOI] Upload file len VPS that bai!
    pause
    exit /b %errorlevel%
)

echo [4] Cai dat va Khoi dong lai tren Server...
echo (Anh nhap mat khau neu duoc hoi lan 2)
ssh %SERVER_USER%@%SERVER_IP% "cd %REMOTE_DIR% && rm -rf .next KETOAN && cp -r web_dao_tao_deploy/* ./ && cp -r web_dao_tao_deploy/.next web_dao_tao_deploy/.env ./ 2>/dev/null; rm -rf web_dao_tao_deploy && npm install --production && npx -y prisma generate && (pm2 restart web_dao_tao || pm2 start npm --name 'web_dao_tao' -- start) && pm2 save"
if %errorlevel% neq 0 (
    echo.
    echo [LOI] Qua trinh cai dat tren Server that bai!
    pause
    exit /b %errorlevel%
)

echo [5] Don dep file tam tren may tinh...
rmdir /s /q "%TEMP_DIR%"
if exist "%TEMP%\deploy.tar.gz" del "%TEMP%\deploy.tar.gz"

echo --- DEPLOY HOAN TAT TREN VPS! ---
pause
