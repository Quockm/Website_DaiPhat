"use server";

import sql from 'mssql';
import fs from 'fs';
import path from 'path';

// Define DB config directly or use your environment variables if any
// This is copied from scratch/migrate.js
const configSource = {
    user: process.env.SQL_USERNAME || process.env.DB_USER || 'sa',
    password: process.env.SQL_PASSWORD || process.env.DB_PASSWORD || '',
    server: process.env.SQL_SERVER_NAME || process.env.DB_SERVER || 'localhost',
    port: parseInt(process.env.SQL_PORT || process.env.DB_PORT || '1433'),
    database: 'GPLX_CDB_CSDT_MOTO',
    options: { encrypt: false, trustServerCertificate: true }
};

const configSourceOto = {
    ...configSource,
    database: 'GPLX_CDB_CSDT_OTO',
};

const configDest = {
    ...configSource,
    database: 'gplx_csdt'
};

async function getColumns(pool: sql.ConnectionPool, tableName: string) {
    const result = await pool.request().query(`
        SELECT COLUMN_NAME 
        FROM INFORMATION_SCHEMA.COLUMNS 
        WHERE TABLE_NAME = '${tableName}'
        AND COLUMNPROPERTY(object_id('${tableName}'), COLUMN_NAME, 'IsIdentity') = 0
    `);
    return result.recordset.map(r => r.COLUMN_NAME);
}

function processValue(colName: string, value: any, mappedCourse: string, newMaDK: string, newAnhPath: string, row: any, dvhcLookup: Function) {
    if (colName === 'MaDK') return newMaDK;
    if (colName === 'MaKhoaHoc') return mappedCourse;
    if (colName === 'DuongDanAnh' && value) return newAnhPath;
    if (colName === 'SoGiayCNTN' && typeof value === 'string') return value.substring(0, 20);
    
    if (colName === 'MaCSDT' && value === '79162') return '79106';
    if (colName === 'MaDVNhanHSo' && value === '79162') return '79106';
    if (colName === 'DonViNhanHSo') {
        if (!value || value === '79162') return '79106';
    }
    
    if (colName === 'NoiCT_MaDVQL') {
        let resolved = dvhcLookup(row['NoiCT_MaDVHC'], row['NoiCT_MaDVQL']);
        return resolved !== null ? resolved : null;
    }
    if (colName === 'NoiCT_MaDVHC') {
        let resolved = dvhcLookup(row['NoiCT_MaDVHC'], row['NoiCT_MaDVQL']);
        return resolved !== null ? row['NoiCT_MaDVHC'] : null;
    }
    if (colName === 'NoiTT_MaDVQL') {
        let resolved = dvhcLookup(row['NoiTT_MaDVHC'], row['NoiTT_MaDVQL']);
        return resolved !== null ? resolved : null;
    }
    if (colName === 'NoiTT_MaDVHC') {
        let resolved = dvhcLookup(row['NoiTT_MaDVHC'], row['NoiTT_MaDVQL']);
        return resolved !== null ? row['NoiTT_MaDVHC'] : null;
    }
    
    return value;
}

async function insertRow(pool: sql.ConnectionPool, tableName: string, columns: string[], dataRow: any, mappedCourse: string, newMaDK: string, newAnhPath: string, dvhcLookup: Function) {
    const request = pool.request();
    let fields: string[] = [];
    let params: string[] = [];
    
    if (columns.includes('DonViNhanHSo') && (dataRow['DonViNhanHSo'] === undefined || dataRow['DonViNhanHSo'] === null)) {
        dataRow['DonViNhanHSo'] = '79106';
    }
    
    for (const col of columns) {
        let val = processValue(col, dataRow[col], mappedCourse, newMaDK, newAnhPath, dataRow, dvhcLookup);
        
        if (val !== undefined && val !== null) {
            request.input(col, val);
            fields.push(`[${col}]`);
            params.push(`@${col}`);
        }
    }
    
    const query = `INSERT INTO [${tableName}] (${fields.join(', ')}) VALUES (${params.join(', ')})`;
    await request.query(query);
}

export async function runMigration(courseMapping: { oldCourse: string, newCourse: string }[], type: 'moto' | 'oto' = 'moto') {
    let poolSource: sql.ConnectionPool | null = null;
    let poolDest: sql.ConnectionPool | null = null;
    try {
        const courseMap = courseMapping.reduce((acc, curr) => {
            if (curr.oldCourse && curr.newCourse) {
                acc[curr.oldCourse.trim()] = curr.newCourse.trim();
            }
            return acc;
        }, {} as Record<string, string>);

        if (Object.keys(courseMap).length === 0) {
            throw new Error("Vui lòng nhập ít nhất 1 cặp mã khóa học để map.");
        }

        const confSrc = type === 'oto' ? configSourceOto : configSource;
        poolSource = await new sql.ConnectionPool(confSrc).connect();
        poolDest = await new sql.ConnectionPool(configDest).connect();
        
        const nlCols = await getColumns(poolDest, 'NguoiLX');
        const hsCols = await getColumns(poolDest, 'NguoiLX_HoSo');
        
        const dvhcRes = await poolDest.request().query('SELECT MaDvhc, MaDVQL FROM DM_DVHC');
        const validDvhc: Record<string, string[]> = {}; 
        for (const r of dvhcRes.recordset) {
            if (!validDvhc[r.MaDvhc]) validDvhc[r.MaDvhc] = [];
            validDvhc[r.MaDvhc].push(r.MaDVQL);
        }
        
        const dvhcLookup = (maDvhc: string, maDvql: string) => {
            if (!maDvhc) return null;
            if (validDvhc[maDvhc] && validDvhc[maDvhc].includes(maDvql)) return maDvql;
            if (validDvhc[maDvhc] && validDvhc[maDvhc].length > 0) return validDvhc[maDvhc][0];
            return null;
        };
        
        const oldCourses = Object.keys(courseMap);
        const reqNl = poolSource.request();
        const reqHs = poolSource.request();
        const courseParams = oldCourses.map((c, idx) => {
            reqNl.input(`c${idx}`, sql.VarChar, c);
            reqHs.input(`c${idx}`, sql.VarChar, c);
            return `@c${idx}`;
        }).join(',');
        
        const nlData = await reqNl.query(`
            SELECT n.* FROM NguoiLX n 
            JOIN NguoiLX_HoSo h ON n.MaDK = h.MaDK
            WHERE h.MaKhoaHoc IN (${courseParams})
        `);
        
        const hsData = await reqHs.query(`
            SELECT h.* FROM NguoiLX_HoSo h 
            WHERE h.MaKhoaHoc IN (${courseParams})
        `);
        
        let successCount = 0;
        let failCount = 0;
        let skippedCount = 0;
        let updatedCount = 0;
        let errors: string[] = [];
        
        for (let i = 0; i < hsData.recordset.length; i++) {
            const hsRow = hsData.recordset[i];
            const nlRow = nlData.recordset.find(n => n.MaDK === hsRow.MaDK);
            
            if (!nlRow) {
                continue;
            }
            
            const oldMaDK = hsRow.MaDK;
            const newMaDK = oldMaDK.replace(/^79162/, '79106');
            const oldCourse = hsRow.MaKhoaHoc;
            const newCourse = courseMap[oldCourse];
            
            let newAnhPath = hsRow.DuongDanAnh;
            
            if (hsRow.DuongDanAnh && typeof hsRow.DuongDanAnh === 'string') {
                newAnhPath = hsRow.DuongDanAnh
                    .replace(oldCourse, newCourse)
                    .replace(/79162/g, '79106');
                
                try {
                    const destFolder = path.dirname(newAnhPath);
                    if (!fs.existsSync(destFolder)) {
                        fs.mkdirSync(destFolder, { recursive: true });
                    }
                    if (fs.existsSync(hsRow.DuongDanAnh)) {
                        fs.copyFileSync(hsRow.DuongDanAnh, newAnhPath);
                    }
                } catch(err: any) {
                    // Ignore copy error or log
                }
            }
            
            try {
                // Insert NguoiLX if not exists
                const checkNl = await poolDest.request()
                    .input('MaDK', newMaDK)
                    .query('SELECT 1 FROM NguoiLX WHERE MaDK = @MaDK');
                
                if (checkNl.recordset.length === 0) {
                    await insertRow(poolDest, 'NguoiLX', nlCols, nlRow, newCourse, newMaDK, newAnhPath, dvhcLookup);
                }
                
                // Insert NguoiLX_HoSo if not exists
                const checkHs = await poolDest.request()
                    .input('MaDK', newMaDK)
                    .query('SELECT MaKhoaHoc FROM NguoiLX_HoSo WHERE MaDK = @MaDK');
                
                if (checkHs.recordset.length === 0) {
                    await insertRow(poolDest, 'NguoiLX_HoSo', hsCols, hsRow, newCourse, newMaDK, newAnhPath, dvhcLookup);
                    successCount++;
                } else {
                    const currentCourse = checkHs.recordset[0].MaKhoaHoc;
                    if (currentCourse !== newCourse) {
                        await poolDest.request()
                            .input('MaDK', newMaDK)
                            .input('MaKhoaHoc', newCourse)
                            .input('DuongDanAnh', newAnhPath || '')
                            .query('UPDATE NguoiLX_HoSo SET MaKhoaHoc = @MaKhoaHoc' + (newAnhPath ? ', DuongDanAnh = @DuongDanAnh' : '') + ' WHERE MaDK = @MaDK');
                        updatedCount++;
                    } else {
                        skippedCount++;
                    }
                }
            } catch(dbErr: any) {
                errors.push(`Lỗi ${newMaDK}: ${dbErr.message}`);
                failCount++;
            }
        }
        
        return {
            success: true,
            message: `Tìm thấy ${hsData.recordset.length} hồ sơ. Chuyển mới: ${successCount}. Cập nhật: ${updatedCount}. Bỏ qua (đã tồn tại & đúng khóa): ${skippedCount}. Thất bại: ${failCount}.`,
            errors: errors.slice(0, 10) // Return only first 10 errors
        };
    } catch(err: any) {
        return { success: false, message: err.message };
    } finally {
        if (poolSource) await poolSource.close();
        if (poolDest) await poolDest.close();
    }
}

export async function getCoursePreview(courseId: string, isSource: boolean, type: 'moto' | 'oto' = 'moto') {
    if (!courseId) return { success: true, data: [] };
    
    let pool: sql.ConnectionPool | null = null;
    try {
        const conf = isSource ? (type === 'oto' ? configSourceOto : configSource) : configDest;
        pool = await new sql.ConnectionPool(conf).connect();
        
        const result = await pool.request()
            .input('courseId', sql.VarChar, courseId)
            .query(`
                SELECT n.HoVaTen, n.SoCMT as cccd, h.MaDK, n.NgaySinh as dob, h.HangDaoTao as hang, h.DuongDanAnh
                FROM NguoiLX n
                JOIN NguoiLX_HoSo h ON n.MaDK = h.MaDK
                WHERE h.MaKhoaHoc = @courseId
            `);
            
        return { success: true, data: result.recordset };
    } catch(err: any) {
        return { success: false, message: err.message };
    } finally {
        if (pool) await pool.close();
    }
}

export async function saveCourseImages(courseId: string, imagesDict: Record<string, string>) {
    try {
        const dir = path.join(process.cwd(), 'public', 'uploads', 'xml_images');
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        const filePath = path.join(dir, `${courseId}.json`);
        fs.writeFileSync(filePath, JSON.stringify(imagesDict), 'utf-8');
        return { success: true };
    } catch (err: any) {
        return { success: false, message: err.message };
    }
}

export async function loadCourseImages(courseId: string) {
    try {
        const filePath = path.join(process.cwd(), 'public', 'uploads', 'xml_images', `${courseId}.json`);
        if (fs.existsSync(filePath)) {
            const data = fs.readFileSync(filePath, 'utf-8');
            return { success: true, data: JSON.parse(data) };
        }
        return { success: true, data: {} };
    } catch (err: any) {
        return { success: false, message: err.message, data: {} };
    }
}

export async function changeMaDKAction(courses: string[]) {
    let pool: sql.ConnectionPool | null = null;
    try {
        if (!courses || courses.length === 0) return { success: false, message: "Không có mã khóa học nào được chọn." };
        pool = await new sql.ConnectionPool(configDest).connect();
        
        const reqList = pool.request();
        const courseParams = courses.map((c, idx) => {
            reqList.input(`c${idx}`, sql.VarChar, c.trim());
            return `@c${idx}`;
        }).join(', ');
        
        const res = await reqList.query(`
            SELECT h.MaKhoaHoc, h.MaDK, n.SoCMT
            FROM NguoiLX_HoSo h
            JOIN NguoiLX n ON h.MaDK = n.MaDK
            WHERE h.MaKhoaHoc IN (${courseParams})
        `);
        
        const students = res.recordset;
        let successCount = 0;
        let failCount = 0;
        let errors: string[] = [];

        for (const student of students) {
            const oldMaDK = student.MaDK.trim();
            const maKhoaHoc = student.MaKhoaHoc.trim();
            
            if (oldMaDK.length < 6) continue;
            
            const prefix = oldMaDK.slice(0, -6);
            const courseTail = maKhoaHoc.slice(-3);
            const studentTail = oldMaDK.slice(-3);
            const newMaDK = prefix + courseTail + studentTail;
            
            if (oldMaDK === newMaDK) {
                successCount++;
                continue;
            }
            
            const transaction = new sql.Transaction(pool);
            try {
                await transaction.begin();
                const req = new sql.Request(transaction);
                req.input('oldMaDK', sql.VarChar, oldMaDK);
                req.input('newMaDK', sql.VarChar, newMaDK);
                
                const checkExist = await req.query(`SELECT MaDK FROM NguoiLX WHERE MaDK = @newMaDK`);
                if (checkExist.recordset.length === 0) {
                    const colRes = await req.query(`
                        SELECT COLUMN_NAME 
                        FROM INFORMATION_SCHEMA.COLUMNS 
                        WHERE TABLE_NAME = 'NguoiLX' AND COLUMN_NAME != 'MaDK'
                    `);
                    const cols = colRes.recordset.map(r => r.COLUMN_NAME).join(', ');
                    await req.query(`
                        INSERT INTO NguoiLX (MaDK, ${cols})
                        SELECT @newMaDK, ${cols}
                        FROM NguoiLX WHERE MaDK = @oldMaDK
                    `);
                }
                
                await req.query(`UPDATE NguoiLX_HoSo SET MaDK = @newMaDK WHERE MaDK = @oldMaDK`);
                try { await req.query(`UPDATE NguoiLX_HinhAnh SET MaDK = @newMaDK WHERE MaDK = @oldMaDK`); } catch(e){}
                try { await req.query(`UPDATE NguoiLX_KhamSucKhoe SET MaDK = @newMaDK WHERE MaDK = @oldMaDK`); } catch(e){}
                try { await req.query(`UPDATE NguoiLX_ChungTu SET MaDK = @newMaDK WHERE MaDK = @oldMaDK`); } catch(e){}
                try { await req.query(`UPDATE DiemSH_ThucHanh SET MaDK = @newMaDK WHERE MaDK = @oldMaDK`); } catch(e){}
                
                await req.query(`DELETE FROM NguoiLX WHERE MaDK = @oldMaDK`);
                await transaction.commit();
                successCount++;
            } catch (err: any) {
                await transaction.rollback();
                failCount++;
                errors.push(`Lỗi ${oldMaDK}: ${err.message}`);
            }
        }
        
        return { success: true, message: `Đổi mã ĐK thành công: ${successCount}, thất bại: ${failCount}.`, errors: errors.slice(0, 10) };
    } catch(err: any) {
        return { success: false, message: err.message };
    } finally {
        if (pool) await pool.close();
    }
}

export async function updateStateAction(courses: string[], currentState: string, newState: string) {
    let pool: sql.ConnectionPool | null = null;
    try {
        if (!courses || courses.length === 0) return { success: false, message: "Không có mã khóa học." };
        pool = await new sql.ConnectionPool(configDest).connect();
        
        const reqUpdate = pool.request()
            .input('currentState', sql.VarChar, currentState)
            .input('newState', sql.VarChar, newState);
        const courseParams = courses.map((c, idx) => {
            reqUpdate.input(`c${idx}`, sql.VarChar, c.trim());
            return `@c${idx}`;
        }).join(', ');
        
        const res = await reqUpdate.query(`
            UPDATE NguoiLX_HoSo
            SET TT_XuLy = @newState
            WHERE TT_XuLy = @currentState AND MaKhoaHoc IN (${courseParams})
        `);
            
        return { success: true, message: `Đã cập nhật trạng thái từ ${currentState} sang ${newState} cho ${res.rowsAffected[0]} hồ sơ.` };
    } catch(err: any) {
        return { success: false, message: err.message };
    } finally {
        if (pool) await pool.close();
    }
}

export async function updateFromExcelAction(base64Excel: string) {
    let pool: sql.ConnectionPool | null = null;
    try {
        const xlsx = await import('xlsx');
        const buffer = Buffer.from(base64Excel.split(',')[1] || base64Excel, 'base64');
        const workbook = xlsx.read(buffer, { type: 'buffer', cellDates: true });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const data = xlsx.utils.sheet_to_json(sheet, { defval: "" });
        
        if (data.length === 0) return { success: false, message: "File Excel trống." };
        
        pool = await new sql.ConnectionPool(configDest).connect();
        
        try {
            await pool.request().query(`ALTER TABLE NguoiLX_HoSo ALTER COLUMN SoGiayCNTN nvarchar(50)`);
        } catch (e) {
            // Ignore
        }
        
        let updatedCount = 0;
        let notFoundCount = 0;
        let errCount = 0;
        let errors: string[] = [];
        
        for (const row of data as any[]) {
            const maDK = String(row["Mã đăng ký"] || "").trim();
            const soCMT = String(row["Số chứng minh"] || "").trim();
            
            if (!maDK && !soCMT) continue;
            
            const soSoTN = row["Số sổ CNTN"] ? String(row["Số sổ CNTN"]).trim() : null;
            const soQDTN = row["Số QĐ"] ? String(row["Số QĐ"]).trim() : null;
            const soCNTN = row["Số CNTN"] ? String(row["Số CNTN"]).trim() : null;
            
            const parseDate = (val: any) => {
                if (!val) return null;
                if (val instanceof Date) {
                    return new Date(val.getTime() + Math.abs(val.getTimezoneOffset() * 60000));
                }
                if (typeof val === 'number') {
                    return new Date(Math.round((val - 25569) * 86400 * 1000));
                }
                const d = new Date(val);
                if (!isNaN(d.getTime())) return d;
                return null;
            };
            
            const ngayVaoSo = parseDate(row["Ngày vào Sổ CNTN"]);
            const ngayQD = parseDate(row["Ngày QĐ"]);
            const ngayIn = parseDate(row["Ngày tháng năm"]);
            const ttXuLy = '13';
            
            let finalMaDK = maDK;
            if (!finalMaDK && soCMT) {
                const resNguoi = await pool.request().query(`SELECT MaDK FROM NguoiLX WHERE SoCMT = '${soCMT.replace(/'/g, "''")}'`);
                if (resNguoi.recordset.length > 0) {
                    finalMaDK = resNguoi.recordset[0].MaDK;
                }
            }
            
            if (!finalMaDK) {
                notFoundCount++;
                continue;
            }
            
            try {
                const request = pool.request();
                request.input('maDK', sql.VarChar, finalMaDK);
                request.input('soSo', sql.NVarChar, soSoTN);
                request.input('soQD', sql.NVarChar, soQDTN);
                request.input('soCNTN', sql.NVarChar, soCNTN);
                request.input('ngayVaoSo', sql.DateTime, ngayVaoSo);
                request.input('ngayQD', sql.DateTime, ngayQD);
                request.input('ngayIn', sql.DateTime, ngayIn);
                request.input('ttXuLy', sql.VarChar, ttXuLy);
                
                const res = await request.query(`
                    UPDATE NguoiLX_HoSo
                    SET SoSoTN = @soSo, SoQuyetDinhTN = @soQD, SoGiayCNTN = @soCNTN,
                        NgayVaoSoTN = @ngayVaoSo, NgayRaQDTN = @ngayQD, NgayInGiayTN = @ngayIn,
                        TT_XuLy = @ttXuLy
                    WHERE MaDK = @maDK
                `);
                
                if (res.rowsAffected[0] > 0) {
                    updatedCount++;
                } else if (soCMT) {
                    const res2 = await request.query(`
                        UPDATE h
                        SET h.SoSoTN = @soSo, h.SoQuyetDinhTN = @soQD, h.SoGiayCNTN = @soCNTN,
                            h.NgayVaoSoTN = @ngayVaoSo, h.NgayRaQDTN = @ngayQD, h.NgayInGiayTN = @ngayIn,
                            h.TT_XuLy = @ttXuLy
                        FROM NguoiLX_HoSo h
                        JOIN NguoiLX n ON h.MaDK = n.MaDK
                        WHERE n.SoCMT = '${soCMT.replace(/'/g, "''")}'
                    `);
                    if (res2.rowsAffected[0] > 0) updatedCount++;
                    else notFoundCount++;
                } else {
                    notFoundCount++;
                }
            } catch(e: any) {
                errCount++;
                errors.push(`Lỗi update cho CMND ${soCMT}: ${e.message}`);
            }
        }
        
        return { success: true, message: `Cập nhật thành công: ${updatedCount} hồ sơ. Không tìm thấy: ${notFoundCount}. Lỗi: ${errCount}.`, errors: errors.slice(0, 10) };
    } catch(err: any) {
        return { success: false, message: err.message };
    } finally {
        if (pool) await pool.close();
    }
}

export async function getCourseStatesAction(course: string) {
    let pool: sql.ConnectionPool | null = null;
    try {
        if (!course) return [];
        pool = await new sql.ConnectionPool(configDest).connect();
        const res = await pool.request()
            .input('course', sql.VarChar, course)
            .query(`
                SELECT h.TT_XuLy, COUNT(*) as count 
                FROM NguoiLX_HoSo h 
                WHERE h.MaKhoaHoc = @course 
                GROUP BY h.TT_XuLy
            `);
        return res.recordset.map(r => ({ state: r.TT_XuLy?.trim() || 'Chưa có', count: r.count }));
    } catch (e) {
        console.error("Lỗi lấy trạng thái:", e);
        return [];
    } finally {
        if (pool) await pool.close();
    }
}
