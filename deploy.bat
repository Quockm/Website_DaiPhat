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
node -e "const fs=require('fs'),path=require('path'),JSZip=require('jszip'),zip=new JSZip(),nmRoot=path.resolve('node_modules'),extMap={};function addDir(d,p){for(const e of fs.readdirSync(d,{withFileTypes:true})){if((p==='.next'&&(e.name==='cache'||e.name==='dev'))||(p==='public'&&e.name==='uploads'))continue;const f=path.join(d,e.name),r=p?p+'/'+e.name:e.name,lst=fs.lstatSync(f);if(lst.isSymbolicLink()){if(r.startsWith('.next/node_modules/')){const real=fs.realpathSync(f);extMap[r.slice('.next/node_modules/'.length)]=path.relative(nmRoot,real).replace(/\\/g,'/');}continue;}if(lst.isDirectory())addDir(f,r);else if(lst.isFile())zip.file(r,fs.readFileSync(f));}}addDir('.next','.next');zip.file('.next/turbopack-externals.json',JSON.stringify(extMap,null,2));if(fs.existsSync('public'))addDir('public','public');for(const e of fs.readdirSync('.',{withFileTypes:true})){if(e.isFile()&&(['package.json','package-lock.json','next.config.ts','zalo_worker.js'].includes(e.name)||e.name.endsWith('.json')))zip.file(e.name,fs.readFileSync(e.name));}if(fs.existsSync('.env'))zip.file('.env.example_deploy',fs.readFileSync('.env'));zip.generateAsync({type:'nodebuffer',compression:'DEFLATE',compressionOptions:{level:6}}).then(b=>{fs.writeFileSync(process.env.TEMP_ZIP,b);console.log('Da nen xong:',(b.length/1048576).toFixed(2),'MB | Externals:',Object.keys(extMap).length);});"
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
ssh %SERVER_USER%@%SERVER_IP% "cd %REMOTE_DIR% && mkdir -p public/uploads && rm -rf .next_prev && ( [ -d .next ] && mv .next .next_prev || true ) && python3 -c \"import zipfile; zipfile.ZipFile('/tmp/web_dao_tao_deploy.zip').extractall('%REMOTE_DIR%')\" && ( [ ! -f .env ] && [ -f .env.example_deploy ] && cp .env.example_deploy .env || true ) && ( grep -q '^JWT_SECRET=' .env || echo \"JWT_SECRET=$(openssl rand -hex 48)\" >> .env ) && rm -f .env.example_deploy /tmp/web_dao_tao_deploy.zip && rm -rf .next_prev && npm install --omit=dev --no-audit --no-fund && node -e \"const fs=require('fs'),path=require('path'),mf='.next/turbopack-externals.json';if(fs.existsSync(mf)){const m=JSON.parse(fs.readFileSync(mf,'utf8'));for(const[k,v]of Object.entries(m)){const base=k.replace(/-[0-9a-f]{16}$/,''),cand=fs.existsSync(path.join('node_modules',v))?v:base,lp=path.posix.join('.next/node_modules',k);fs.mkdirSync(path.dirname(lp),{recursive:true});fs.rmSync(lp,{recursive:true,force:true});fs.symlinkSync(path.posix.relative(path.posix.dirname(lp),path.posix.join('node_modules',cand)),lp);}}\" && (pm2 restart web_dao_tao --update-env || pm2 start npm --name 'web_dao_tao' -- start) && (pm2 restart zalo_worker --update-env || pm2 start zalo_worker.js --name 'zalo_worker') && pm2 save"
if %errorlevel% neq 0 (
    echo [LOI] Qua trinh cap nhat tren VPS that bai!
    pause
    exit /b %errorlevel%
)

if exist "%TEMP_ZIP%" del /f /q "%TEMP_ZIP%"
echo --- DEPLOY HOAN TAT TREN VPS! ---
pause
