@echo off
chcp 65001 >nul
echo --- BAT DAU DEPLOY WEB LEN VPS (NHANH - DONG GOI ZIP) ---

set SERVER_IP=103.142.27.52
set SERVER_USER=root
set REMOTE_DIR=/var/www/web_dao_tao
set TEMP_ZIP=%TEMP%\web_dao_tao_deploy.zip

echo [1] Xoa thu muc .next cu (tranh loi junction Turbopack) va Build moi...
if exist ".next" rmdir /s /q ".next"
call npm run build
if %errorlevel% neq 0 (
    echo.
    echo [LOI] Build that bai! Vui long kiem tra lai code.
    pause
    exit /b %errorlevel%
)

echo [2] Dong goi ban build thanh file ZIP (bo qua public/uploads de giu nguyen file tren VPS)...
node -e "const fs=require('fs'),path=require('path'),JSZip=require('jszip'),zip=new JSZip();function addDir(d,p){for(const e of fs.readdirSync(d,{withFileTypes:true})){if((p==='.next'&&e.name==='cache')||(p==='public'&&e.name==='uploads'))continue;const f=path.join(d,e.name),r=p?p+'/'+e.name:e.name,st=fs.statSync(f);if(st.isDirectory())addDir(f,r);else if(st.isFile())zip.file(r,fs.readFileSync(f));}}addDir('.next','.next');if(fs.existsSync('public'))addDir('public','public');if(fs.existsSync('prisma'))addDir('prisma','prisma');for(const e of fs.readdirSync('.',{withFileTypes:true})){if(e.isFile()&&(['package.json','package-lock.json','next.config.ts','.env','zalo_worker.js'].includes(e.name)||e.name.endsWith('.json')))zip.file(e.name,fs.readFileSync(e.name));}zip.generateAsync({type:'nodebuffer',compression:'DEFLATE',compressionOptions:{level:6}}).then(b=>{fs.writeFileSync(process.env.TEMP_ZIP,b);console.log('Da nen xong:',(b.length/1048576).toFixed(2),'MB');});"
if %errorlevel% neq 0 (
    echo [LOI] Dong goi ZIP that bai!
    pause
    exit /b %errorlevel%
)

echo [3] Day file ZIP len VPS (%SERVER_IP%)...
scp "%TEMP_ZIP%" %SERVER_USER%@%SERVER_IP%:/tmp/web_dao_tao_deploy.zip
if %errorlevel% neq 0 (
    echo [LOI] Upload file len VPS that bai!
    pause
    exit /b %errorlevel%
)

echo [4] Giai nen, cai dat va Khoi dong lai tren VPS...
ssh %SERVER_USER%@%SERVER_IP% "cd %REMOTE_DIR% && mkdir -p public/uploads && rm -rf .next_prev && ( [ -d .next ] && mv .next .next_prev || true ) && python3 -c \"import zipfile; zipfile.ZipFile('/tmp/web_dao_tao_deploy.zip').extractall('%REMOTE_DIR%')\" && rm -f /tmp/web_dao_tao_deploy.zip && rm -rf .next_prev && npm install --omit=dev --no-audit --no-fund && (pm2 restart web_dao_tao --update-env || pm2 start npm --name 'web_dao_tao' -- start) && pm2 save"
if %errorlevel% neq 0 (
    echo [LOI] Qua trinh cap nhat tren VPS that bai!
    pause
    exit /b %errorlevel%
)

if exist "%TEMP_ZIP%" del /f /q "%TEMP_ZIP%"
echo --- DEPLOY HOAN TAT TREN VPS! ---
pause
