# -*- coding: utf-8 -*-
"""
Phần mềm Quản lý & Cập nhật Kết quả Đào tạo / Xét Tốt Nghiệp Học viên GPLX (Mô tô & Ô tô)
- Tự động kiểm tra và cài đặt thư viện Python còn thiếu (pyodbc, openpyxl, xlrd) khi khởi động
- Tự động dò tìm SQL Server ODBC Driver phù hợp nhất trên máy Windows
- Ẩn hoàn toàn cấu hình Server/User/Password
- Gồm 3 chế độ chuyên biệt (3 Tab):
  1. 🏍️ HỆ MÔ TÔ (GPLX_CDB_CSDT_MOTO):
     - Chọn khóa học, tìm kiếm học viên theo tên gần giống (có dấu/không dấu/gõ tắt/CCCD/Mã ĐK)
     - Tìm kiếm trong khóa hoặc trên toàn bộ các khóa
     - Ngày BĐ thực tế, Ngày KT thực tế, Ngày ra QĐTN hiển thị & nhập dạng dd-mm-yyyy -> lưu chuẩn DB
     - Hậu tố Giấy CNTN tự động mặc định (-A1 / -A)
     - Ngày sửa (NgaySua) chạy theo đồng hồ thời gian thực (hoặc chọn ngày khác), giãn cách vài giây/HV
  2. 🚗 HỆ Ô TÔ - NHẬP HTKH TỪ FILE EXCEL / CSV (GPLX_CDB_CSDT_OTO):
     - Upload file Excel (.xlsx, .xls) hoặc .csv theo mẫu 19 cột kết quả đào tạo Ô tô
     - Tự động làm tròn 1 chữ số sau dấu phẩy (Round Half Up) cho toàn bộ 9 cột giờ/km thực hành và điểm thi
     - Tự động đối sánh học viên với DB Ô tô theo Số CCCD (tự bù số 0 ở đầu nếu Excel làm mất) + Hạng đào tạo
     - BƯỚC KIỂM TRA & XÁC NHẬN TRƯỚC KHI CẬP NHẬT: Cửa sổ đối chiếu chi tiết từng cột
  3. 📂 HỆ Ô TÔ - CẬP NHẬT KQTN CHO PHẦN MỀM CŨ (File KQTN_OLD -> gplx_csdt):
     - Đọc file Excel KQTN_OLD (hỗ trợ chuyển đổi linh hoạt giữa Sheet1, Sheet2...)
     - Tự động đối sánh học viên với CSDL phần mềm cũ (gplx_csdt) theo Số CCCD / Mã ĐK
     - Cập nhật chuẩn các trường: Số sổ CNTN (SoSoTN), Ngày vào sổ (NgayVaoSoTN), Số QĐ (SoQuyetDinhTN),
       Ngày QĐ (NgayRaQDTN), Số CNTN (SoGiayCNTN), Ngày in giấy (NgayInGiayTN), TT_XuLy='09' (lưu TT_XuLy_Old),
       NgaySua theo đồng hồ thời gian thực giãn cách vài giây/HV.
"""

import csv
import importlib
import os
import random
import subprocess
import sys
import unicodedata
from datetime import date, datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP
from difflib import SequenceMatcher
import tkinter as tk
from tkinter import ttk, messagebox, filedialog


# ==============================================================================
# 1. TỰ ĐỘNG KIỂM TRA & CÀI ĐẶT THƯ VIỆN CÒN THIẾU
# ==============================================================================
REQUIRED_PACKAGES = [
    ("pyodbc", "pyodbc"),
    ("openpyxl", "openpyxl"),
    ("xlrd", "xlrd"),
]


def _get_python_cli_executable() -> str:
    """Lấy đường dẫn python.exe (thay vì pythonw.exe) để chạy pip ổn định trên Windows."""
    exe = sys.executable
    if exe.lower().endswith("pythonw.exe"):
        candidate = exe[:-11] + "python.exe"
        if os.path.exists(candidate):
            return candidate
    return exe


def ensure_required_packages():
    """
    Kiểm tra các thư viện trong REQUIRED_PACKAGES.
    Nếu thiếu sẽ hiện cửa sổ thông báo và tự động chạy pip install.
    """
    missing = []
    for mod_name, pip_name in REQUIRED_PACKAGES:
        try:
            importlib.import_module(mod_name)
        except ImportError:
            missing.append((mod_name, pip_name))

    if not missing:
        return

    splash = tk.Tk()
    splash.title("Đang cài đặt thư viện tự động...")
    splash.geometry("500x155")
    splash.resizable(False, False)

    lbl_title = tk.Label(
        splash,
        text="Phát hiện máy chưa có đủ thư viện cần thiết.\nĐang tự động tải và cài đặt, vui lòng đợi giây lát...",
        font=("Segoe UI", 10, "bold"),
        fg="#0d47a1",
        pady=12,
    )
    lbl_title.pack()

    status_var = tk.StringVar(value="Đang chuẩn bị...")
    lbl_status = tk.Label(splash, textvariable=status_var, font=("Segoe UI", 9))
    lbl_status.pack(pady=4)
    splash.update()

    py_exe = _get_python_cli_executable()
    creation_flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)

    try:
        subprocess.run(
            [py_exe, "-m", "pip", "--version"],
            check=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            creationflags=creation_flags,
        )
    except Exception:
        status_var.set("Đang kích hoạt công cụ pip (ensurepip)...")
        splash.update()
        subprocess.run(
            [py_exe, "-m", "ensurepip", "--upgrade"],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            creationflags=creation_flags,
        )

    for mod_name, pip_name in missing:
        status_var.set(f"Đang cài đặt thư viện: {pip_name} ...")
        splash.update()

        cmd = [py_exe, "-m", "pip", "install", "--upgrade", pip_name]
        res = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            creationflags=creation_flags,
        )
        if res.returncode != 0:
            cmd_user = [
                py_exe,
                "-m",
                "pip",
                "install",
                "--user",
                "--upgrade",
                pip_name,
            ]
            res = subprocess.run(
                cmd_user,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                creationflags=creation_flags,
            )
            if res.returncode != 0:
                splash.destroy()
                err_detail = (res.stderr or res.stdout or "").strip()
                root_err = tk.Tk()
                root_err.withdraw()
                messagebox.showerror(
                    "Lỗi tự động cài đặt thư viện",
                    f"Không thể tự động cài đặt thư viện '{pip_name}'.\n"
                    f"Vui lòng kiểm tra kết nối mạng Internet!\n\nChi tiết lỗi:\n{err_detail[:500]}",
                )
                sys.exit(1)

    splash.destroy()
    importlib.invalidate_caches()


try:
    import pyodbc  # noqa: E402
    import openpyxl  # noqa: E402
    import xlrd  # noqa: E402
except ImportError:
    ensure_required_packages()
    import pyodbc  # noqa: E402
    import openpyxl  # noqa: E402
    import xlrd  # noqa: E402


# ==============================================================================
# 2. CẤU HÌNH KẾT NỐI NGẦM & CÁC HÀM TIỆN ÍCH CHUNG
# ==============================================================================
_DB_SERVER = "14.161.44.90,51433"
_DB_MOTO = "GPLX_CDB_CSDT_MOTO"
_DB_OTO = "GPLX_CDB_CSDT_OTO"
_DB_OLD_CSDT = "gplx_csdt"
_DB_UID = "sa"
_DB_PWD = "!Quoc21101997"


def get_best_sql_driver() -> str:
    """Tự động chọn SQL Server ODBC Driver tốt nhất hiện có trên máy Windows."""
    installed = list(pyodbc.drivers())
    preferred_order = [
        "ODBC Driver 18 for SQL Server",
        "ODBC Driver 17 for SQL Server",
        "ODBC Driver 13.1 for SQL Server",
        "ODBC Driver 13 for SQL Server",
        "ODBC Driver 11 for SQL Server",
        "SQL Server Native Client 11.0",
        "SQL Server Native Client 10.0",
        "SQL Server",
    ]
    for drv in preferred_order:
        if drv in installed:
            return drv
    for drv in installed:
        if "sql server" in drv.lower():
            return drv
    return "SQL Server"


TRANG_THAI_NAMES = {
    "01": "01 - Mới tiếp nhận",
    "02": "02 - Chờ duyệt",
    "03": "03 - Đã nhận ảnh chân dung",
    "05": "05 - Đã lập BC1",
    "06": "06 - Không duyệt BC1",
    "07": "07 - Đã duyệt BC1",
    "09": "09 - Đạt tốt nghiệp",
    "10": "10 - Không đạt tốt nghiệp",
    "11": "11 - Đã lập BC2",
    "12": "12 - Đã gửi BC2",
    "13": "13 - Đã duyệt BC2",
    "14": "14 - Từ chối BC2",
    "16": "16 - Đạt sát hạch",
    "17": "17 - Chưa đạt sát hạch",
}


def round_1_decimal(val) -> float:
    """
    Làm tròn chuẩn toán học 1 chữ số sau dấu phẩy (ROUND_HALF_UP: .x5 làm tròn lên .x+1).
    Ví dụ:
      34.733245 -> 34.7
      154.38039 -> 154.4
      7.75      -> 7.8
      7.25      -> 7.3
      812.95    -> 813.0
    """
    if val is None or str(val).strip() == "":
        return 0.0
    s = str(val).strip().replace(",", ".")
    d = Decimal(s)
    rounded = d.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
    return float(rounded)


def fmt_1_decimal(val) -> str:
    """Hiển thị số đã làm tròn 1 chữ số sau dấu phẩy."""
    if val is None or val == "":
        return ""
    try:
        return f"{float(val):.1f}"
    except Exception:
        return str(val)


def remove_vietnamese_accents(text: str) -> str:
    """Bỏ dấu tiếng Việt và chuyển về chữ thường để so khớp tên gần giống."""
    if not text:
        return ""
    text = text.replace("đ", "d").replace("Đ", "D")
    normalized = unicodedata.normalize("NFD", text)
    without_accents = "".join(
        ch for ch in normalized if unicodedata.category(ch) != "Mn"
    )
    return " ".join(without_accents.lower().split())


def is_fuzzy_name_match(
    query: str, full_name: str, madk: str = "", socmt: str = ""
) -> bool:
    """Kiểm tra học viên có khớp gần giống với từ khóa tìm kiếm hay không."""
    q_raw = (query or "").strip().lower()
    if not q_raw:
        return True

    if q_raw in (madk or "").lower() or q_raw in (socmt or "").lower():
        return True

    name_lower = " ".join((full_name or "").lower().split())
    if q_raw in name_lower:
        return True

    q_norm = remove_vietnamese_accents(q_raw)
    name_norm = remove_vietnamese_accents(full_name)
    if not q_norm:
        return True
    if q_norm in name_norm:
        return True

    q_tokens = q_norm.split()
    name_tokens = name_norm.split()
    if not name_tokens:
        return False

    for qt in q_tokens:
        if any(qt in nt for nt in name_tokens):
            continue
        if len(qt) >= 3 and any(
            SequenceMatcher(None, qt, nt).ratio() >= 0.72 for nt in name_tokens
        ):
            continue
        return False

    return True


def get_default_suffix(hang_gplx: str, hang_dt: str) -> str:
    """
    Tính hậu tố Số Giấy CNTN mặc định chuẩn theo DB của Mô tô và Ô tô:
      + A1m / A1 -> -A1
      + A2 / Am / A -> -A
      + B1 / B11 / B2 / B / B.01 / B01 -> -B
      + C1 -> -C1
    """
    h_gplx = (hang_gplx or "").strip().upper()
    h_dt = (hang_dt or "").strip().upper()

    if h_gplx in ("A1M", "A1", "A.03") or h_dt in ("A1M", "A1", "A.03"):
        return "-A1"
    if h_gplx in ("A2", "AM", "A") or h_dt in ("A2", "AM", "A"):
        return "-A"
    if h_gplx in ("B1", "B11", "B2", "B", "B01", "B.01") or h_dt in (
        "B",
        "B.01",
        "B01",
        "B1",
        "B11",
        "B2",
    ):
        return "-B"
    if h_gplx == "C1" or h_dt == "C1":
        return "-C1"
    if h_gplx in ("C", "CM") or h_dt in ("C", "CM"):
        return "-C"
    if h_dt:
        return f"-{hang_dt.strip()}"
    if h_gplx:
        return f"-{hang_gplx.strip()}"
    return "-A"


def yyyymmdd_to_ddmmyyyy(val: str) -> str:
    """Chuyển chuỗi YYYYMMDD trong DB sang dd-mm-yyyy để hiển thị trên UI."""
    s = (val or "").strip()
    if len(s) == 8 and s.isdigit():
        return f"{s[6:8]}-{s[4:6]}-{s[0:4]}"
    return s


def ddmmyyyy_to_yyyymmdd(val: str, field_label: str) -> str:
    """Kiểm tra chuỗi dd-mm-yyyy trên UI và chuyển về YYYYMMDD chuẩn của DB."""
    s = (val or "").strip().replace("/", "-")
    try:
        dt = datetime.strptime(s, "%d-%m-%Y")
        return dt.strftime("%Y%m%d")
    except ValueError:
        raise ValueError(
            f"Trường '{field_label}' ({val}) không đúng định dạng dd-mm-yyyy (VD: 17-09-2026)!"
        )


def parse_ddmmyyyy_to_datetime(val: str, field_label: str) -> datetime:
    """Kiểm tra chuỗi dd-mm-yyyy trên UI và chuyển về datetime (00:00:00) chuẩn của DB."""
    s = (val or "").strip().replace("/", "-")
    try:
        return datetime.strptime(s, "%d-%m-%Y")
    except ValueError:
        raise ValueError(
            f"Trường '{field_label}' ({val}) không đúng định dạng dd-mm-yyyy (VD: 26-09-2026)!"
        )


def parse_flexible_date(val) -> datetime:
    """Đọc ngày tháng từ file Excel / CSV với mọi định dạng phổ biến."""
    if isinstance(val, datetime):
        return val.replace(hour=0, minute=0, second=0, microsecond=0)
    if isinstance(val, date):
        return datetime(val.year, val.month, val.day)

    s = str(val or "").strip()
    if not s:
        raise ValueError("Ngày trống")

    s_date = s.split()[0].replace("/", "-")
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%Y%m%d"):
        try:
            return datetime.strptime(s_date, fmt)
        except ValueError:
            pass
    raise ValueError(f"Không nhận diện được định dạng ngày: '{val}'")


def normalize_cccd(raw_val) -> str:
    """Chuẩn hóa Số CCCD đọc từ Excel/CSV (tự động bù số 0 ở đầu nếu Excel ép kiểu số làm mất số 0)."""
    if raw_val is None:
        return ""
    if isinstance(raw_val, float):
        s = str(int(raw_val))
    else:
        s = str(raw_val).strip()
        if s.endswith(".0"):
            s = s[:-2]
    s = "".join(ch for ch in s if ch.isdigit())
    if len(s) == 11:
        s = "0" + s
    return s


def read_tabular_file(file_path: str) -> list:
    """Đọc danh sách các dòng từ file .xlsx, .xls, hoặc .csv."""
    ext = os.path.splitext(file_path)[1].lower()
    rows = []

    if ext == ".xlsx":
        wb = openpyxl.load_workbook(file_path, data_only=True)
        for sheet_name in wb.sheetnames:
            ws = wb[sheet_name]
            for r in ws.iter_rows(values_only=True):
                rows.append(list(r))
        wb.close()
    elif ext == ".xls":
        wb = xlrd.open_workbook(file_path)
        for sheet in wb.sheets():
            for r_idx in range(sheet.nrows):
                row_vals = []
                for c_idx in range(sheet.ncols):
                    cell = sheet.cell(r_idx, c_idx)
                    if cell.ctype == xlrd.XL_CELL_DATE:
                        dt_tuple = xlrd.xldate_as_tuple(cell.value, wb.datemode)
                        row_vals.append(datetime(*dt_tuple[:3]))
                    else:
                        row_vals.append(cell.value)
                rows.append(row_vals)
    else:
        content = None
        for enc in ("utf-8-sig", "utf-8", "utf-16", "cp1258", "latin1"):
            try:
                with open(file_path, "r", encoding=enc) as f:
                    content = f.read()
                break
            except Exception:
                continue
        if content is None:
            raise ValueError("Không thể đọc bảng mã của file CSV!")

        sample_line = next((ln for ln in content.splitlines() if ln.strip()), "")
        delim = ","
        if sample_line.count(";") > sample_line.count(","):
            delim = ";"
        elif sample_line.count("\t") > sample_line.count(","):
            delim = "\t"

        reader = csv.reader(content.splitlines(), delimiter=delim)
        for r in reader:
            rows.append(r)

    return rows


def get_excel_sheet_names(file_path: str) -> list:
    """Lấy danh sách các Sheet trong file Excel (.xlsx, .xls) hoặc trả về ['Dữ liệu CSV']."""
    ext = os.path.splitext(file_path)[1].lower()
    if ext == ".xlsx":
        try:
            wb = openpyxl.load_workbook(file_path, read_only=True)
            names = list(wb.sheetnames)
            wb.close()
            return names
        except Exception:
            return ["Sheet1"]
    elif ext == ".xls":
        try:
            wb = xlrd.open_workbook(file_path, on_demand=True)
            names = wb.sheet_names()
            return names
        except Exception:
            return ["Sheet1"]
    return ["Dữ liệu CSV"]


def read_tabular_sheet(file_path: str, sheet_name: str = None) -> list:
    """Đọc dữ liệu từ 1 Sheet cụ thể của file Excel (.xlsx, .xls) hoặc file CSV."""
    ext = os.path.splitext(file_path)[1].lower()
    rows = []

    if ext == ".xlsx":
        wb = openpyxl.load_workbook(file_path, data_only=True)
        target_sheets = [sheet_name] if (sheet_name and sheet_name in wb.sheetnames) else wb.sheetnames
        for s in target_sheets:
            ws = wb[s]
            for r in ws.iter_rows(values_only=True):
                rows.append(list(r))
        wb.close()
    elif ext == ".xls":
        wb = xlrd.open_workbook(file_path)
        target_sheets = [sheet_name] if (sheet_name and sheet_name in wb.sheet_names()) else wb.sheet_names()
        for s in target_sheets:
            sheet = wb.sheet_by_name(s)
            for r_idx in range(sheet.nrows):
                row_vals = []
                for c_idx in range(sheet.ncols):
                    cell = sheet.cell(r_idx, c_idx)
                    if cell.ctype == xlrd.XL_CELL_DATE:
                        dt_tuple = xlrd.xldate_as_tuple(cell.value, wb.datemode)
                        row_vals.append(datetime(*dt_tuple[:3]))
                    else:
                        row_vals.append(cell.value)
                rows.append(row_vals)
    else:
        return read_tabular_file(file_path)

    return rows


def safe_parse_date(val):
    """Phân tích ngày tháng an toàn, trả về None nếu ô trống hoặc lỗi."""
    if val is None or str(val).strip() == "":
        return None
    try:
        return parse_flexible_date(val)
    except Exception:
        return None


def normalize_so_so(raw_val) -> str:
    """Chuẩn hóa Số sổ CNTN từ file Excel."""
    if raw_val is None:
        return ""
    if isinstance(raw_val, float):
        return str(int(raw_val))
    s = str(raw_val).strip()
    if s.endswith(".0"):
        s = s[:-2]
    return s


def normalize_so_cntn(raw_val) -> str:
    """Chuẩn hóa Số CNTN đọc từ file Excel."""
    if raw_val is None:
        return ""
    if isinstance(raw_val, float):
        return str(int(raw_val))
    s = str(raw_val).strip()
    if s.endswith(".0"):
        s = s[:-2]
    return s


# ==============================================================================
# 3. GIAO DIỆN CHÍNH CỦA PHẦN MỀM (EMBEDDABLE PANEL)
# ==============================================================================
class GraduationUpdaterPanel(ttk.Frame):
    def __init__(self, parent, app_ref=None):
        super().__init__(parent)
        self.app_ref = app_ref
        self.sql_driver = get_best_sql_driver()

        # Dữ liệu Tab Mô tô
        self.moto_courses_cache = {}
        self.moto_students_data = []

        # Dữ liệu Tab Ô tô (Import Excel/CSV - GPLX_CDB_CSDT_OTO)
        self.oto_imported_rows = []

        # Dữ liệu Tab Ô tô phần mềm cũ (KQTN_OLD -> gplx_csdt)
        self.old_oto_imported_rows = []
        self.old_oto_sheet_names = []

        self._setup_style()
        self._build_ui()
        self._tick_clock()
        self.after(250, self.load_moto_courses)
        self.after(350, self.auto_load_default_old_oto_file)

    def _setup_style(self):
        style = ttk.Style(self)
        style.configure(
            "Header.TLabel", font=("Segoe UI", 10, "bold"), foreground="#0d47a1"
        )

    def _get_connection(self, db_name: str):
        extra_opts = ""
        if "17" in self.sql_driver or "18" in self.sql_driver:
            extra_opts = "TrustServerCertificate=yes;"

        server_str = _DB_SERVER
        uid_str = _DB_UID
        pwd_str = _DB_PWD
        target_db = db_name

        if self.app_ref is not None:
            try:
                srv = self.app_ref.server_var.get().strip()
                prt = self.app_ref.port_var.get().strip()
                if srv:
                    server_str = f"{srv},{prt}" if prt and "," not in srv else srv
                u = self.app_ref.user_var.get().strip()
                p = self.app_ref.pass_var.get().strip() if hasattr(self.app_ref, "pass_var") else ""
                if u:
                    uid_str = u
                if p:
                    pwd_str = p
                if db_name == _DB_MOTO and hasattr(self.app_ref, "db_moto_var"):
                    target_db = self.app_ref.db_moto_var.get().strip() or _DB_MOTO
                elif db_name == _DB_OTO and hasattr(self.app_ref, "db_oto_var"):
                    target_db = self.app_ref.db_oto_var.get().strip() or _DB_OTO
                elif db_name == _DB_OLD_CSDT and hasattr(self.app_ref, "db_dest_var"):
                    target_db = self.app_ref.db_dest_var.get().strip() or _DB_OLD_CSDT
            except Exception:
                pass

        conn_str = (
            f"DRIVER={{{self.sql_driver}}};"
            f"SERVER={server_str};"
            f"DATABASE={target_db};"
            f"UID={uid_str};"
            f"PWD={pwd_str};"
            f"{extra_opts}"
            f"Connection Timeout=8;"
        )
        return pyodbc.connect(conn_str)

    def _build_ui(self):
        self.notebook = ttk.Notebook(self)
        self.notebook.pack(fill="both", expand=True, padx=4, pady=(4, 2))

        self.tab_moto = ttk.Frame(self.notebook)
        self.tab_oto = ttk.Frame(self.notebook)
        self.tab_old_oto = ttk.Frame(self.notebook)
        self.tab_extra_tools = ttk.Frame(self.notebook)

        self.notebook.add(
            self.tab_moto, text="  🏍️ 1. XÉT TỐT NGHIỆP MÔ TÔ (Theo Khóa / Tìm Tên)  "
        )
        self.notebook.add(
            self.tab_oto,
            text="  🚗 2. NHẬP HTKH Ô TÔ (Upload File Excel / CSV Mẫu - Kiểm Tra & Xác Nhận)  ",
        )
        self.notebook.add(
            self.tab_old_oto,
            text="  📂 3. KQTN Ô TÔ - PHẦN MỀM CŨ (File KQTN_OLD -> GPLX_CSDT)  ",
        )
        self.notebook.add(
            self.tab_extra_tools,
            text="  🔧 4. ĐỔI MÃ ĐK & TRẠNG THÁI HỒ SƠ (GPLX_CSDT)  ",
        )

        self._build_moto_tab()
        self._build_oto_tab()
        self._build_old_oto_tab()

        status_bar = ttk.Frame(self, padding=(10, 4))
        status_bar.pack(fill="x")
        self.status_var = tk.StringVar(
            value=f"Sẵn sàng. (Driver kết nối: {self.sql_driver})"
        )
        ttk.Label(status_bar, textvariable=self.status_var, foreground="#424242").pack(
            side="left"
        )

    # ==========================================================================
    # ĐỒNG HỒ THỜI GIAN THỰC CHO CÁC TAB
    # ==========================================================================
    def _tick_clock(self):
        now_str = datetime.now().strftime("%d-%m-%Y %H:%M:%S")
        if hasattr(self, "moto_use_live_clock_var") and self.moto_use_live_clock_var.get():
            self.moto_ngay_sua_var.set(now_str)
        if hasattr(self, "oto_use_live_clock_var") and self.oto_use_live_clock_var.get():
            self.oto_ngay_sua_var.set(now_str)
        if hasattr(self, "old_oto_use_live_clock_var") and self.old_oto_use_live_clock_var.get():
            self.old_oto_ngay_sua_var.set(now_str)
        self.after(1000, self._tick_clock)

    def _parse_clock_input(self, use_live: bool, raw_str: str) -> datetime:
        if use_live:
            return datetime.now().replace(microsecond=random.randint(100, 950) * 1000)
        raw = (raw_str or "").strip().replace("/", "-")
        for fmt in ("%d-%m-%Y %H:%M:%S", "%d-%m-%Y %H:%M"):
            try:
                dt = datetime.strptime(raw, fmt)
                return dt.replace(microsecond=random.randint(100, 950) * 1000)
            except ValueError:
                pass
        try:
            dt_date = datetime.strptime(raw, "%d-%m-%Y")
            now = datetime.now()
            return dt_date.replace(
                hour=now.hour,
                minute=now.minute,
                second=now.second,
                microsecond=random.randint(100, 950) * 1000,
            )
        except ValueError:
            raise ValueError(
                "Ngày sửa không đúng định dạng 'dd-mm-yyyy HH:MM:SS' hoặc 'dd-mm-yyyy'!"
            )

    # ==========================================================================
    # TAB 1: XÉT TỐT NGHIỆP MÔ TÔ
    # ==========================================================================
    def _build_moto_tab(self):
        top_frame = ttk.LabelFrame(
            self.tab_moto,
            text=" 1. Chọn Khóa Học Mô Tô & Tìm Kiếm Học Viên ",
            padding=(12, 8),
        )
        top_frame.pack(fill="x", padx=8, pady=(8, 4))

        ttk.Label(top_frame, text="Khóa học:", style="Header.TLabel").grid(
            row=0, column=0, sticky="w", padx=(0, 6), pady=2
        )
        self.moto_course_var = tk.StringVar()
        self.moto_course_cb = ttk.Combobox(
            top_frame, textvariable=self.moto_course_var, width=46
        )
        self.moto_course_cb.grid(row=0, column=1, sticky="w", padx=(0, 8), pady=2)
        self.moto_course_cb.bind("<<ComboboxSelected>>", self.on_moto_course_selected)

        ttk.Button(
            top_frame, text="🔄 Tải DS Khóa", command=self.load_moto_courses
        ).grid(row=0, column=2, sticky="w", padx=(0, 8), pady=2)

        ttk.Button(
            top_frame, text="📋 Tải Học Viên Khóa Này", command=self.load_moto_students
        ).grid(row=0, column=3, sticky="w", padx=(0, 18), pady=2)

        ttk.Label(top_frame, text="Lọc trạng thái:").grid(
            row=0, column=4, sticky="w", padx=(0, 6), pady=2
        )
        self.moto_filter_var = tk.StringVar(value="Tất cả")
        self.moto_filter_cb = ttk.Combobox(
            top_frame,
            textvariable=self.moto_filter_var,
            width=28,
            state="readonly",
            values=[
                "Tất cả",
                "Chưa đạt TN (TT <> 09, 13, 16)",
                "03 - Đã nhận ảnh chân dung",
                "09 - Đạt tốt nghiệp",
                "10 - Không đạt tốt nghiệp",
                "13 - Đã duyệt BC2",
            ],
        )
        self.moto_filter_cb.grid(row=0, column=5, sticky="w", pady=2)
        self.moto_filter_cb.bind(
            "<<ComboboxSelected>>", lambda e: self.refresh_moto_table()
        )

        ttk.Label(
            top_frame,
            text="🔎 Tìm tên HV gần giống:",
            style="Header.TLabel",
        ).grid(row=1, column=0, sticky="w", padx=(0, 6), pady=(8, 2))

        self.moto_search_var = tk.StringVar()
        self.moto_search_entry = ttk.Entry(
            top_frame,
            textvariable=self.moto_search_var,
            width=48,
            font=("Segoe UI", 10),
        )
        self.moto_search_entry.grid(
            row=1, column=1, sticky="w", padx=(0, 8), pady=(8, 2)
        )
        self.moto_search_entry.bind(
            "<KeyRelease>", lambda e: self.refresh_moto_table()
        )
        self.moto_search_entry.bind("<Return>", lambda e: self.refresh_moto_table())

        ttk.Button(
            top_frame,
            text="✖ Xóa tìm kiếm",
            command=self.clear_moto_search,
        ).grid(row=1, column=2, sticky="w", padx=(0, 8), pady=(8, 2))

        ttk.Button(
            top_frame,
            text="🌐 Tìm tên này trên TOÀN BỘ các khóa",
            command=self.search_moto_across_all_courses,
        ).grid(row=1, column=3, columnspan=2, sticky="w", padx=(0, 8), pady=(8, 2))

        ttk.Label(
            top_frame,
            text="(Hỗ trợ gõ không dấu, có dấu, gõ tắt từng từ hoặc Mã ĐK / CCCD)",
            foreground="#616161",
            font=("Segoe UI", 8, "italic"),
        ).grid(row=1, column=5, sticky="w", pady=(8, 2))

        self.moto_course_info_var = tk.StringVar(value="Chưa chọn khóa học.")
        ttk.Label(
            top_frame,
            textvariable=self.moto_course_info_var,
            foreground="#1565c0",
            font=("Segoe UI", 9, "bold"),
        ).grid(row=2, column=0, columnspan=6, sticky="w", pady=(6, 0))

        cfg_frame = ttk.LabelFrame(
            self.tab_moto,
            text=" 2. Thông Số Xét Tốt Nghiệp Mô Tô (Hiển thị dd-mm-yyyy -> Lưu chuẩn DB) ",
            padding=(12, 8),
        )
        cfg_frame.pack(fill="x", padx=8, pady=4)

        ttk.Label(cfg_frame, text="Ngày BĐ thực tế (dd-mm-yyyy):").grid(
            row=0, column=0, sticky="w", padx=(0, 6), pady=3
        )
        self.moto_tg_batdau_var = tk.StringVar()
        ttk.Entry(
            cfg_frame,
            textvariable=self.moto_tg_batdau_var,
            width=14,
            font=("Segoe UI", 9, "bold"),
        ).grid(row=0, column=1, sticky="w", padx=(0, 18), pady=3)

        ttk.Label(cfg_frame, text="Ngày KT thực tế (dd-mm-yyyy):").grid(
            row=0, column=2, sticky="w", padx=(0, 6), pady=3
        )
        self.moto_tg_ketthuc_var = tk.StringVar()
        ttk.Entry(
            cfg_frame,
            textvariable=self.moto_tg_ketthuc_var,
            width=14,
            font=("Segoe UI", 9, "bold"),
        ).grid(row=0, column=3, sticky="w", padx=(0, 18), pady=3)

        ttk.Label(cfg_frame, text="Ngày ra QĐTN (dd-mm-yyyy):").grid(
            row=0, column=4, sticky="w", padx=(0, 6), pady=3
        )
        self.moto_ngay_qdtn_var = tk.StringVar()
        ttk.Entry(
            cfg_frame,
            textvariable=self.moto_ngay_qdtn_var,
            width=14,
            font=("Segoe UI", 9, "bold"),
        ).grid(row=0, column=5, sticky="w", padx=(0, 18), pady=3)

        ttk.Label(cfg_frame, text="Hậu tố Giấy CNTN:").grid(
            row=0, column=6, sticky="w", padx=(0, 6), pady=3
        )
        self.moto_suffix_display_var = tk.StringVar(
            value="Mặc định theo hạng (-A1 / -A)"
        )
        ttk.Label(
            cfg_frame,
            textvariable=self.moto_suffix_display_var,
            foreground="#2e7d32",
            font=("Segoe UI", 9, "bold"),
        ).grid(row=0, column=7, sticky="w", pady=3)

        ttk.Label(cfg_frame, text="Ngày sửa (dd-mm-yyyy HH:MM:SS):").grid(
            row=1, column=0, sticky="w", padx=(0, 6), pady=4
        )
        self.moto_ngay_sua_var = tk.StringVar(
            value=datetime.now().strftime("%d-%m-%Y %H:%M:%S")
        )
        self.moto_ngay_sua_entry = ttk.Entry(
            cfg_frame,
            textvariable=self.moto_ngay_sua_var,
            width=20,
            font=("Consolas", 10, "bold"),
            state="readonly",
        )
        self.moto_ngay_sua_entry.grid(
            row=1, column=1, sticky="w", padx=(0, 12), pady=4
        )

        self.moto_use_live_clock_var = tk.BooleanVar(value=True)
        ttk.Checkbutton(
            cfg_frame,
            text="Lấy thời điểm hiện tại theo đồng hồ (Bỏ tích để chọn/nhập ngày khác)",
            variable=self.moto_use_live_clock_var,
            command=self._on_toggle_moto_clock,
        ).grid(row=1, column=2, columnspan=3, sticky="w", padx=(0, 18), pady=4)

        ttk.Label(cfg_frame, text="Giãn cách NgaySua (giây):").grid(
            row=1, column=5, sticky="e", padx=(0, 6), pady=4
        )
        delay_box = ttk.Frame(cfg_frame)
        delay_box.grid(row=1, column=6, columnspan=2, sticky="w", pady=4)
        self.moto_min_delay_var = tk.StringVar(value="3.1")
        self.moto_max_delay_var = tk.StringVar(value="5.6")
        ttk.Entry(delay_box, textvariable=self.moto_min_delay_var, width=5).pack(
            side="left"
        )
        ttk.Label(delay_box, text=" đến ").pack(side="left")
        ttk.Entry(delay_box, textvariable=self.moto_max_delay_var, width=5).pack(
            side="left"
        )
        ttk.Label(delay_box, text=" giây / HV").pack(side="left")

        act_frame = ttk.Frame(self.tab_moto, padding=(8, 4))
        act_frame.pack(fill="x")

        ttk.Button(
            act_frame,
            text="☑️ Chọn tất cả (đang hiển thị)",
            command=self.moto_select_all,
        ).pack(side="left", padx=(0, 6))
        ttk.Button(
            act_frame, text="🔲 Bỏ chọn tất cả", command=self.moto_deselect_all
        ).pack(side="left", padx=(0, 6))
        ttk.Button(
            act_frame,
            text="⚡ Chọn các HV Chưa Đạt TN",
            command=self.moto_select_ungraduated,
        ).pack(side="left", padx=(0, 18))

        ttk.Button(
            act_frame,
            text="✅ CẬP NHẬT ĐẠT TỐT NGHIỆP (Các HV đang chọn)",
            command=lambda: self.update_moto_selected_students(pass_grad=True),
        ).pack(side="left", padx=(0, 10))

        ttk.Button(
            act_frame,
            text="❌ CẬP NHẬT KHÔNG ĐẠT TN (Các HV đang chọn)",
            command=lambda: self.update_moto_selected_students(pass_grad=False),
        ).pack(side="left", padx=(0, 10))

        self.moto_selection_count_var = tk.StringVar(value="Đang chọn: 0 học viên")
        ttk.Label(
            act_frame,
            textvariable=self.moto_selection_count_var,
            font=("Segoe UI", 9, "bold"),
            foreground="#2e7d32",
        ).pack(side="right")

        table_frame = ttk.Frame(self.tab_moto, padding=(8, 4))
        table_frame.pack(fill="both", expand=True)

        cols = (
            "stt",
            "makhoahoc",
            "madk",
            "hoten",
            "ngaysinh",
            "socmt",
            "hang",
            "tt_xuly",
            "ketluan",
            "sogiaycntn",
            "tgbatdau",
            "tgketthuc",
            "ngayqdtn",
            "ngaysua",
        )
        self.moto_tree = ttk.Treeview(
            table_frame, columns=cols, show="headings", selectmode="extended"
        )
        headers = {
            "stt": ("STT", 45, "center"),
            "makhoahoc": ("Mã Khóa", 105, "center"),
            "madk": ("Mã ĐK", 160, "center"),
            "hoten": ("Họ và tên", 175, "w"),
            "ngaysinh": ("Ngày sinh", 85, "center"),
            "socmt": ("Số CCCD/CMT", 105, "center"),
            "hang": ("Hạng", 70, "center"),
            "tt_xuly": ("Trạng thái (TT_XuLy)", 160, "w"),
            "ketluan": ("Kết luận", 70, "center"),
            "sogiaycntn": ("Số Giấy CNTN", 180, "center"),
            "tgbatdau": ("Ngày BĐ TT", 90, "center"),
            "tgketthuc": ("Ngày KT TT", 90, "center"),
            "ngayqdtn": ("Ngày ra QĐTN", 90, "center"),
            "ngaysua": ("Ngày sửa (NgaySua)", 140, "center"),
        }
        for col, (text, width, anchor) in headers.items():
            self.moto_tree.heading(col, text=text)
            self.moto_tree.column(col, width=width, anchor=anchor)

        self.moto_tree.tag_configure("pass_row", background="#e8f5e9")
        self.moto_tree.tag_configure("fail_row", background="#ffebee")
        self.moto_tree.tag_configure("pending_row", background="#fff8e1")

        vsb = ttk.Scrollbar(
            table_frame, orient="vertical", command=self.moto_tree.yview
        )
        hsb = ttk.Scrollbar(
            table_frame, orient="horizontal", command=self.moto_tree.xview
        )
        self.moto_tree.configure(yscrollcommand=vsb.set, xscrollcommand=hsb.set)

        self.moto_tree.grid(row=0, column=0, sticky="nsew")
        vsb.grid(row=0, column=1, sticky="ns")
        hsb.grid(row=1, column=0, sticky="ew")
        table_frame.rowconfigure(0, weight=1)
        table_frame.columnconfigure(0, weight=1)

        self.moto_tree.bind("<<TreeviewSelect>>", self._on_moto_tree_select)

    def _on_toggle_moto_clock(self):
        if self.moto_use_live_clock_var.get():
            self.moto_ngay_sua_entry.configure(state="readonly")
            self.moto_ngay_sua_var.set(datetime.now().strftime("%d-%m-%Y %H:%M:%S"))
        else:
            self.moto_ngay_sua_entry.configure(state="normal")
            self.moto_ngay_sua_entry.focus_set()

    def clear_moto_search(self):
        self.moto_search_var.set("")
        self.refresh_moto_table()

    def _on_moto_tree_select(self, event=None):
        sel = self.moto_tree.selection()
        total_shown = len(self.moto_tree.get_children())
        self.moto_selection_count_var.set(
            f"Đang chọn: {len(sel)} / {total_shown} học viên hiển thị"
        )

    def load_moto_courses(self):
        try:
            self.status_var.set("Đang tải danh sách khóa học Mô tô...")
            self.update_idletasks()
            conn = self._get_connection(_DB_MOTO)
            cur = conn.cursor()
            cur.execute(
                """
                SELECT TOP 200
                    k.MaKH, k.TenKH, k.HangGPLX, k.HangDT, k.NgayKG, k.NgayBG,
                    COUNT(h.MaDK) AS TongHV,
                    SUM(CASE WHEN h.TT_XuLy IN ('09','11','12','13','16','17') THEN 1 ELSE 0 END) AS DaTN,
                    SUM(CASE WHEN h.TT_XuLy NOT IN ('09','11','12','13','16','17') THEN 1 ELSE 0 END) AS ChuaTN
                FROM dbo.KhoaHoc k
                LEFT JOIN dbo.NguoiLX_HoSo h ON h.MaKhoaHoc = k.MaKH
                GROUP BY k.MaKH, k.TenKH, k.HangGPLX, k.HangDT, k.NgayKG, k.NgayBG
                ORDER BY k.NgayKG DESC, k.MaKH DESC
                """
            )
            rows = cur.fetchall()
            conn.close()

            self.moto_courses_cache.clear()
            display_list = []
            for r in rows:
                (
                    makh,
                    tenkh,
                    hang_gplx,
                    hang_dt,
                    ngay_kg,
                    ngay_bg,
                    tong_hv,
                    da_tn,
                    chua_tn,
                ) = r
                label = f"{makh} | Hạng {hang_dt or hang_gplx} | HV: {tong_hv} (Đạt: {da_tn}, Chưa: {chua_tn})"
                self.moto_courses_cache[label] = {
                    "MaKH": makh,
                    "TenKH": tenkh,
                    "HangGPLX": hang_gplx or "",
                    "HangDT": hang_dt or "",
                    "NgayKG": ngay_kg,
                    "NgayBG": ngay_bg,
                    "TongHV": tong_hv or 0,
                    "DaTN": da_tn or 0,
                    "ChuaTN": chua_tn or 0,
                }
                self.moto_courses_cache[makh] = self.moto_courses_cache[label]
                display_list.append(label)

            self.moto_course_cb["values"] = display_list
            if display_list:
                self.moto_course_cb.current(0)
                self.on_moto_course_selected()
            else:
                self.moto_course_var.set("")
                self.moto_students_data.clear()
                self.refresh_moto_table()
            self.status_var.set(f"Đã tải {len(display_list)} khóa học hệ Mô tô.")
        except Exception as e:
            messagebox.showerror(
                "Lỗi kết nối CSDL Mô tô", f"Không thể tải danh sách khóa học:\n{e}"
            )
            self.status_var.set("Lỗi kết nối CSDL Mô tô.")

    def _get_selected_moto_course_meta(self):
        val = self.moto_course_var.get().strip()
        if val in self.moto_courses_cache:
            return self.moto_courses_cache[val]
        makh = val.split("|")[0].strip()
        return self.moto_courses_cache.get(makh, {"MaKH": makh})

    def on_moto_course_selected(self, event=None):
        meta = self._get_selected_moto_course_meta()
        if not meta or not meta.get("MaKH"):
            return
        makh = meta["MaKH"]
        ngay_kg = meta.get("NgayKG")
        ngay_bg = meta.get("NgayBG")
        hang_gplx = meta.get("HangGPLX", "")
        hang_dt = meta.get("HangDT", "")

        kg_str = ngay_kg.strftime("%d-%m-%Y") if isinstance(ngay_kg, datetime) else ""
        bg_str = ngay_bg.strftime("%d-%m-%Y") if isinstance(ngay_bg, datetime) else ""

        default_suffix = get_default_suffix(hang_gplx, hang_dt)
        self.moto_suffix_display_var.set(
            f"{default_suffix} (Mặc định theo hạng {hang_dt or hang_gplx})"
        )

        self.moto_course_info_var.set(
            f"Hệ: Mô tô  |  Khóa: {makh} ({meta.get('TenKH', '')})  |  "
            f"Hạng: {hang_gplx} ({hang_dt})  |  Khai giảng: {kg_str}  |  Bế giảng: {bg_str}  |  "
            f"Tổng HV: {meta.get('TongHV', 0)} (Đã đạt/duyệt: {meta.get('DaTN', 0)} | Chưa đạt: {meta.get('ChuaTN', 0)})"
        )

        if isinstance(ngay_kg, datetime):
            self.moto_tg_batdau_var.set(ngay_kg.strftime("%d-%m-%Y"))
        if isinstance(ngay_bg, datetime):
            self.moto_tg_ketthuc_var.set(ngay_bg.strftime("%d-%m-%Y"))
            self.moto_ngay_qdtn_var.set(
                (ngay_bg + timedelta(days=1)).strftime("%d-%m-%Y")
            )

        self.load_moto_students()

    def load_moto_students(self):
        meta = self._get_selected_moto_course_meta()
        makh = meta.get("MaKH", "").strip()
        if not makh:
            messagebox.showwarning(
                "Chưa chọn khóa", "Vui lòng chọn hoặc nhập Mã khóa học!"
            )
            return

        try:
            self.status_var.set(f"Đang tải danh sách học viên khóa {makh}...")
            self.update_idletasks()
            conn = self._get_connection(_DB_MOTO)
            cur = conn.cursor()

            cur.execute(
                """
                SELECT
                    h.MaKhoaHoc,
                    h.MaDK,
                    nlx.HoVaTen,
                    nlx.NgaySinh,
                    nlx.SoCMT,
                    h.HangGPLX,
                    h.HangDaoTao,
                    h.TT_XuLy,
                    h.KetLuanCSDT,
                    h.SoGiayCNTN,
                    h.TGBatDau,
                    h.TGKetThuc,
                    h.NgayRaQDTN,
                    h.NgaySua
                FROM dbo.NguoiLX_HoSo h
                LEFT JOIN dbo.NguoiLX nlx ON nlx.MaDK = h.MaDK
                WHERE h.MaKhoaHoc = ?
                ORDER BY h.SoHoSo, h.MaDK
                """,
                (makh,),
            )
            rows = cur.fetchall()
            conn.close()

            self._populate_moto_students_from_rows(rows, update_course_dates=True)
            self.status_var.set(
                f"Đã tải {len(self.moto_students_data)} học viên của khóa {makh}."
            )
        except Exception as e:
            messagebox.showerror(
                "Lỗi truy vấn", f"Không thể tải danh sách học viên:\n{e}"
            )

    def search_moto_across_all_courses(self):
        q = self.moto_search_var.get().strip()
        if not q:
            messagebox.showinfo(
                "Nhập tên cần tìm",
                "Vui lòng gõ tên học viên (hoặc Mã ĐK / CCCD) vào ô 'Tìm tên HV gần giống' trước!",
            )
            self.moto_search_entry.focus_set()
            return

        try:
            self.status_var.set(
                f"Đang tìm kiếm '{q}' trên toàn bộ các khóa học Mô tô..."
            )
            self.update_idletasks()
            conn = self._get_connection(_DB_MOTO)
            cur = conn.cursor()

            cur.execute(
                """
                SELECT
                    h.MaKhoaHoc,
                    h.MaDK,
                    nlx.HoVaTen,
                    nlx.NgaySinh,
                    nlx.SoCMT,
                    h.HangGPLX,
                    h.HangDaoTao,
                    h.TT_XuLy,
                    h.KetLuanCSDT,
                    h.SoGiayCNTN,
                    h.TGBatDau,
                    h.TGKetThuc,
                    h.NgayRaQDTN,
                    h.NgaySua
                FROM dbo.NguoiLX_HoSo h
                LEFT JOIN dbo.NguoiLX nlx ON nlx.MaDK = h.MaDK
                ORDER BY h.MaKhoaHoc DESC, h.SoHoSo, h.MaDK
                """
            )
            all_rows = cur.fetchall()
            conn.close()

            matched_rows = [
                r
                for r in all_rows
                if is_fuzzy_name_match(q, r[2] or "", r[1] or "", r[4] or "")
            ]

            self._populate_moto_students_from_rows(
                matched_rows, update_course_dates=False
            )
            self.moto_course_info_var.set(
                f"🌐 KẾT QUẢ TÌM TOÀN HỆ THỐNG MÔ TÔ cho từ khóa '{q}': Tìm thấy {len(matched_rows)} học viên."
            )
            self.status_var.set(
                f"Tìm thấy {len(matched_rows)} học viên khớp gần giống với '{q}' trên toàn hệ thống Mô tô."
            )
        except Exception as e:
            messagebox.showerror(
                "Lỗi tìm kiếm", f"Không thể tìm kiếm toàn hệ thống:\n{e}"
            )

    def _populate_moto_students_from_rows(self, rows, update_course_dates=True):
        self.moto_students_data = []
        sample_tgbd = None
        sample_tgkt = None
        sample_qdtn = None

        for r in rows:
            (
                makhoahoc,
                madk,
                hoten,
                ngaysinh,
                socmt,
                hang_gplx,
                hang_dt,
                tt_xuly,
                ketluan,
                sogiaycntn,
                tgbatdau,
                tgketthuc,
                ngayqdtn,
                ngaysua,
            ) = r

            if tgbatdau and not sample_tgbd:
                sample_tgbd = tgbatdau
            if tgketthuc and not sample_tgkt:
                sample_tgkt = tgketthuc
            if isinstance(ngayqdtn, datetime) and not sample_qdtn:
                sample_qdtn = ngayqdtn.strftime("%d-%m-%Y")

            self.moto_students_data.append(
                {
                    "MaKhoaHoc": makhoahoc or "",
                    "MaDK": madk,
                    "HoVaTen": hoten or "",
                    "NgaySinh": yyyymmdd_to_ddmmyyyy(str(ngaysinh or "")),
                    "SoCMT": socmt or "",
                    "HangGPLX": hang_gplx or "",
                    "HangDaoTao": hang_dt or "",
                    "TT_XuLy": str(tt_xuly or ""),
                    "KetLuanCSDT": ketluan,
                    "SoGiayCNTN": sogiaycntn or "",
                    "TGBatDau": tgbatdau or "",
                    "TGKetThuc": tgketthuc or "",
                    "NgayRaQDTN": ngayqdtn.strftime("%d-%m-%Y")
                    if isinstance(ngayqdtn, datetime)
                    else "",
                    "NgaySua": ngaysua.strftime("%d-%m-%Y %H:%M:%S")
                    if isinstance(ngaysua, datetime)
                    else "",
                }
            )

        if update_course_dates:
            if sample_tgbd:
                self.moto_tg_batdau_var.set(yyyymmdd_to_ddmmyyyy(sample_tgbd))
            if sample_tgkt:
                self.moto_tg_ketthuc_var.set(yyyymmdd_to_ddmmyyyy(sample_tgkt))
            if sample_qdtn:
                self.moto_ngay_qdtn_var.set(sample_qdtn)

            if self.moto_students_data:
                s0 = self.moto_students_data[0]
                suf = get_default_suffix(s0["HangGPLX"], s0["HangDaoTao"])
                self.moto_suffix_display_var.set(
                    f"{suf} (Mặc định theo hạng {s0['HangGPLX']}/{s0['HangDaoTao']})"
                )

        self.refresh_moto_table()

    def refresh_moto_table(self):
        for item in self.moto_tree.get_children():
            self.moto_tree.delete(item)

        flt = self.moto_filter_var.get()
        search_q = self.moto_search_var.get().strip()

        idx = 0
        for s in self.moto_students_data:
            tt = s["TT_XuLy"]
            if flt == "Chưa đạt TN (TT <> 09, 13, 16)" and tt in (
                "09",
                "11",
                "12",
                "13",
                "16",
                "17",
            ):
                continue
            elif flt == "03 - Đã nhận ảnh chân dung" and tt != "03":
                continue
            elif flt == "09 - Đạt tốt nghiệp" and tt != "09":
                continue
            elif flt == "10 - Không đạt tốt nghiệp" and tt != "10":
                continue
            elif flt == "13 - Đã duyệt BC2" and tt != "13":
                continue

            if search_q and not is_fuzzy_name_match(
                search_q, s["HoVaTen"], s["MaDK"], s["SoCMT"]
            ):
                continue

            idx += 1
            tt_label = TRANG_THAI_NAMES.get(tt, tt)
            kl = s["KetLuanCSDT"]
            kl_str = (
                "Đạt"
                if kl is True or kl == 1
                else ("Không đạt" if kl is False or kl == 0 else "")
            )

            if tt in ("09", "11", "12", "13", "16"):
                tag = "pass_row"
            elif tt == "10":
                tag = "fail_row"
            else:
                tag = "pending_row"

            self.moto_tree.insert(
                "",
                "end",
                iid=s["MaDK"],
                values=(
                    idx,
                    s["MaKhoaHoc"],
                    s["MaDK"],
                    s["HoVaTen"],
                    s["NgaySinh"],
                    s["SoCMT"],
                    f"{s['HangGPLX']} ({s['HangDaoTao']})",
                    tt_label,
                    kl_str,
                    s["SoGiayCNTN"],
                    yyyymmdd_to_ddmmyyyy(s["TGBatDau"]),
                    yyyymmdd_to_ddmmyyyy(s["TGKetThuc"]),
                    s["NgayRaQDTN"],
                    s["NgaySua"],
                ),
                tags=(tag,),
            )
        self._on_moto_tree_select()

    def moto_select_all(self):
        self.moto_tree.selection_set(self.moto_tree.get_children())
        self._on_moto_tree_select()

    def moto_deselect_all(self):
        self.moto_tree.selection_remove(self.moto_tree.selection())
        self._on_moto_tree_select()

    def moto_select_ungraduated(self):
        to_select = []
        student_map = {s["MaDK"]: s for s in self.moto_students_data}
        for iid in self.moto_tree.get_children():
            st = student_map.get(iid)
            if st and st["TT_XuLy"] not in ("09", "11", "12", "13", "16", "17"):
                to_select.append(iid)
        self.moto_tree.selection_set(to_select)
        self._on_moto_tree_select()

    def update_moto_selected_students(self, pass_grad=True):
        selected_iids = list(self.moto_tree.selection())
        if not selected_iids:
            messagebox.showwarning(
                "Chưa chọn học viên",
                "Vui lòng chọn ít nhất 1 học viên trong bảng (hoặc bấm 'Chọn các HV Chưa Đạt TN')!",
            )
            return

        try:
            tg_batdau_db = ddmmyyyy_to_yyyymmdd(
                self.moto_tg_batdau_var.get(), "Ngày BĐ thực tế"
            )
            tg_ketthuc_db = ddmmyyyy_to_yyyymmdd(
                self.moto_tg_ketthuc_var.get(), "Ngày KT thực tế"
            )
            if pass_grad:
                qdtn_dt = parse_ddmmyyyy_to_datetime(
                    self.moto_ngay_qdtn_var.get(), "Ngày ra QĐTN"
                )
            else:
                qdtn_dt = None

            base_time = self._parse_clock_input(
                self.moto_use_live_clock_var.get(), self.moto_ngay_sua_var.get()
            )
        except ValueError as err:
            messagebox.showerror("Sai định dạng ngày tháng", str(err))
            return

        try:
            min_d = float(self.moto_min_delay_var.get().strip())
            max_d = float(self.moto_max_delay_var.get().strip())
            if min_d < 0 or max_d < min_d:
                raise ValueError
        except ValueError:
            messagebox.showerror(
                "Sai thông số",
                "Giãn cách giây NgaySua phải là số hợp lệ (VD: 3.1 đến 5.6)!",
            )
            return

        student_map = {s["MaDK"]: s for s in self.moto_students_data}
        action_name = (
            "ĐẠT TỐT NGHIỆP (TT_XuLy = '09')"
            if pass_grad
            else "KHÔNG ĐẠT TỐT NGHIỆP (TT_XuLy = '10')"
        )

        sample_st = student_map.get(selected_iids[0], {})
        sample_suffix = get_default_suffix(
            sample_st.get("HangGPLX", ""), sample_st.get("HangDaoTao", "")
        )

        confirm_msg = (
            f"Bạn có chắc chắn muốn cập nhật {len(selected_iids)} học viên Mô tô đang chọn sang trạng thái:\n"
            f"👉 {action_name}\n\n"
            f"• Ngày BĐ thực tế: {self.moto_tg_batdau_var.get().strip()}  (Lưu DB: {tg_batdau_db})\n"
            f"• Ngày KT thực tế: {self.moto_tg_ketthuc_var.get().strip()}  (Lưu DB: {tg_ketthuc_db})\n"
            f"• Ngày ra QĐTN: {self.moto_ngay_qdtn_var.get().strip() if pass_grad else 'NULL'}\n"
            f"• Số Giấy CNTN: <MaDK>{sample_suffix if pass_grad else ' (Rỗng)'} (Tự động theo hạng)\n"
            f"• Ngày sửa bắt đầu: {base_time.strftime('%d-%m-%Y %H:%M:%S')} (cách nhau {min_d}s – {max_d}s / HV)"
        )
        if not messagebox.askyesno("Xác nhận cập nhật Mô tô", confirm_msg):
            return

        try:
            conn = self._get_connection(_DB_MOTO)
            cur = conn.cursor()
            cur_time = base_time

            updated_count = 0
            for idx, madk in enumerate(selected_iids):
                if idx > 0:
                    step_sec = random.uniform(min_d, max_d)
                    cur_time = cur_time + timedelta(seconds=step_sec)
                    cur_time = cur_time.replace(
                        microsecond=random.randint(100, 950) * 1000
                    )

                st = student_map.get(madk, {})
                suffix = get_default_suffix(
                    st.get("HangGPLX", ""), st.get("HangDaoTao", "")
                )

                if pass_grad:
                    new_tt = "09"
                    ket_luan = 1
                    so_cntn = f"{madk}{suffix}"
                    ngay_qd = qdtn_dt
                else:
                    new_tt = "10"
                    ket_luan = 0
                    so_cntn = ""
                    ngay_qd = None

                cur.execute(
                    """
                    UPDATE dbo.NguoiLX_HoSo
                    SET TT_XuLy = ?,
                        KetLuanCSDT = ?,
                        SoGiayCNTN = ?,
                        TGBatDau = ?,
                        TGKetThuc = ?,
                        NgayRaQDTN = ?,
                        NgaySua = ?
                    WHERE MaDK = ?
                    """,
                    (
                        new_tt,
                        ket_luan,
                        so_cntn,
                        tg_batdau_db,
                        tg_ketthuc_db,
                        ngay_qd,
                        cur_time,
                        madk,
                    ),
                )
                updated_count += cur.rowcount

            conn.commit()
            conn.close()

            messagebox.showinfo(
                "Cập nhật thành công",
                f"Đã cập nhật thành công {updated_count}/{len(selected_iids)} học viên Mô tô sang {action_name}!\n"
                f"Thời gian NgaySua trải đều từ {base_time.strftime('%d-%m-%Y %H:%M:%S')} "
                f"đến {cur_time.strftime('%d-%m-%Y %H:%M:%S')}.",
            )
            self.load_moto_courses()
        except Exception as e:
            messagebox.showerror(
                "Lỗi khi cập nhật", f"Có lỗi xảy ra khi lưu vào CSDL Mô tô:\n{e}"
            )

    # ==========================================================================
    # TAB 2: NHẬP KẾT QUẢ ĐÀO TẠO (HTKH) Ô TÔ TỪ FILE EXCEL / CSV MẪU
    # ==========================================================================
    def _build_oto_tab(self):
        top_frame = ttk.LabelFrame(
            self.tab_oto,
            text=" 1. Upload File Excel / CSV Kết Quả Đào Tạo (HTKH) Ô Tô & Đối Sánh CSDL ",
            padding=(12, 8),
        )
        top_frame.pack(fill="x", padx=8, pady=(8, 4))

        ttk.Button(
            top_frame,
            text="📂 Chọn File Excel / CSV Mẫu Ô Tô...",
            command=self.browse_and_load_oto_file,
        ).grid(row=0, column=0, sticky="w", padx=(0, 10), pady=2)

        self.oto_file_path_var = tk.StringVar(
            value="Chưa chọn file. Hãy bấm 'Chọn File Excel / CSV Mẫu Ô Tô...' để tải dữ liệu."
        )
        ttk.Label(
            top_frame,
            textvariable=self.oto_file_path_var,
            foreground="#0d47a1",
            font=("Segoe UI", 9, "bold"),
        ).grid(row=0, column=1, columnspan=3, sticky="w", padx=(0, 12), pady=2)

        ttk.Button(
            top_frame,
            text="🔄 Đối sánh lại với CSDL Ô Tô",
            command=self.rematch_oto_with_db,
        ).grid(row=0, column=4, sticky="e", padx=(0, 6), pady=2)

        ttk.Label(
            top_frame,
            text="🔎 Tìm tên HV gần giống:",
            style="Header.TLabel",
        ).grid(row=1, column=0, sticky="w", padx=(0, 6), pady=(8, 2))

        self.oto_search_var = tk.StringVar()
        self.oto_search_entry = ttk.Entry(
            top_frame,
            textvariable=self.oto_search_var,
            width=42,
            font=("Segoe UI", 10),
        )
        self.oto_search_entry.grid(
            row=1, column=1, sticky="w", padx=(0, 8), pady=(8, 2)
        )
        self.oto_search_entry.bind("<KeyRelease>", lambda e: self.refresh_oto_table())

        ttk.Button(
            top_frame,
            text="✖ Xóa tìm",
            command=lambda: (self.oto_search_var.set(""), self.refresh_oto_table()),
        ).grid(row=1, column=2, sticky="w", padx=(0, 14), pady=(8, 2))

        ttk.Label(top_frame, text="Lọc hiển thị:").grid(
            row=1, column=3, sticky="e", padx=(0, 6), pady=(8, 2)
        )
        self.oto_filter_var = tk.StringVar(value="Tất cả dòng trong file")
        self.oto_filter_cb = ttk.Combobox(
            top_frame,
            textvariable=self.oto_filter_var,
            width=32,
            state="readonly",
            values=[
                "Tất cả dòng trong file",
                "Khớp CSDL & Chưa duyệt BC2 (Sẵn sàng cập nhật)",
                "Khớp CSDL (Tất cả)",
                "Không tìm thấy trong CSDL Ô tô",
            ],
        )
        self.oto_filter_cb.grid(row=1, column=4, sticky="w", pady=(8, 2))
        self.oto_filter_cb.bind(
            "<<ComboboxSelected>>", lambda e: self.refresh_oto_table()
        )

        self.oto_summary_var = tk.StringVar(
            value="Quy tắc tự động: Tất cả giờ/km thực hành & điểm thi được làm tròn chuẩn 1 chữ số sau dấu phẩy (VD: 34.733 -> 34.7 | 7.75 -> 7.8). Ngày hiển thị dd-mm-yyyy -> Lưu chuẩn DB."
        )
        ttk.Label(
            top_frame,
            textvariable=self.oto_summary_var,
            foreground="#1565c0",
            font=("Segoe UI", 9, "bold"),
        ).grid(row=2, column=0, columnspan=5, sticky="w", pady=(6, 0))

        # 2. Khung Cấu hình Ngày sửa (NgaySua) & Hậu tố mặc định Ô tô
        cfg_frame = ttk.LabelFrame(
            self.tab_oto,
            text=" 2. Cấu Hình Thời Gian Cập Nhật (NgaySua) & Quy Tắc Chuẩn Hóa Ô Tô ",
            padding=(12, 6),
        )
        cfg_frame.pack(fill="x", padx=8, pady=4)

        ttk.Label(cfg_frame, text="Ngày sửa (dd-mm-yyyy HH:MM:SS):").grid(
            row=0, column=0, sticky="w", padx=(0, 6), pady=3
        )
        self.oto_ngay_sua_var = tk.StringVar(
            value=datetime.now().strftime("%d-%m-%Y %H:%M:%S")
        )
        self.oto_ngay_sua_entry = ttk.Entry(
            cfg_frame,
            textvariable=self.oto_ngay_sua_var,
            width=20,
            font=("Consolas", 10, "bold"),
            state="readonly",
        )
        self.oto_ngay_sua_entry.grid(
            row=0, column=1, sticky="w", padx=(0, 12), pady=3
        )

        self.oto_use_live_clock_var = tk.BooleanVar(value=True)
        ttk.Checkbutton(
            cfg_frame,
            text="Lấy thời điểm hiện tại theo đồng hồ (Bỏ tích để chọn/nhập ngày khác)",
            variable=self.oto_use_live_clock_var,
            command=self._on_toggle_oto_clock,
        ).grid(row=0, column=2, sticky="w", padx=(0, 18), pady=3)

        ttk.Label(cfg_frame, text="Giãn cách NgaySua (giây):").grid(
            row=0, column=3, sticky="e", padx=(0, 6), pady=3
        )
        delay_box = ttk.Frame(cfg_frame)
        delay_box.grid(row=0, column=4, sticky="w", padx=(0, 18), pady=3)
        self.oto_min_delay_var = tk.StringVar(value="3.1")
        self.oto_max_delay_var = tk.StringVar(value="5.6")
        ttk.Entry(delay_box, textvariable=self.oto_min_delay_var, width=5).pack(
            side="left"
        )
        ttk.Label(delay_box, text=" đến ").pack(side="left")
        ttk.Entry(delay_box, textvariable=self.oto_max_delay_var, width=5).pack(
            side="left"
        )
        ttk.Label(delay_box, text=" giây / HV").pack(side="left")

        ttk.Label(
            cfg_frame,
            text="Hậu tố CNTN mặc định: Hạng B/B01 -> -B | Hạng C1 -> -C1",
            foreground="#2e7d32",
            font=("Segoe UI", 9, "bold"),
        ).grid(row=0, column=5, sticky="w", pady=3)

        # 3. Thanh công cụ Thao tác Ô tô
        act_frame = ttk.Frame(self.tab_oto, padding=(8, 4))
        act_frame.pack(fill="x")

        ttk.Button(
            act_frame,
            text="☑️ Chọn tất cả HV khớp DB",
            command=self.oto_select_all_matched,
        ).pack(side="left", padx=(0, 6))
        ttk.Button(
            act_frame, text="🔲 Bỏ chọn tất cả", command=self.oto_deselect_all
        ).pack(side="left", padx=(0, 6))
        ttk.Button(
            act_frame,
            text="⚡ Chọn các HV Chưa Đạt TN (TT='03')",
            command=self.oto_select_ungraduated,
        ).pack(side="left", padx=(0, 16))

        ttk.Button(
            act_frame,
            text="✅ CẬP NHẬT HTKH VÀO DB Ô TÔ (Các HV đang chọn)",
            command=self.quick_update_oto_students,
        ).pack(side="left", padx=(0, 8))

        ttk.Button(
            act_frame,
            text="🔍 Kiểm tra dữ liệu & Soi 17 cột...",
            command=self.open_oto_preview_and_confirm_dialog,
        ).pack(side="left", padx=(0, 10))

        self.oto_selection_count_var = tk.StringVar(value="Đang chọn: 0 học viên")
        ttk.Label(
            act_frame,
            textvariable=self.oto_selection_count_var,
            font=("Segoe UI", 9, "bold"),
            foreground="#2e7d32",
        ).pack(side="right")

        # 4. Bảng Xem Trước & Đối Sánh Dữ Liệu Ô tô
        table_frame = ttk.Frame(self.tab_oto, padding=(8, 4))
        table_frame.pack(fill="both", expand=True)

        cols = (
            "stt",
            "match_status",
            "makh_db",
            "madk_db",
            "hoten",
            "ngaysinh",
            "cccd",
            "khoa_file",
            "hang",
            "tt_db",
            "tgbd",
            "tgkt",
            "ngay_htkh",
            "tg_hinh",
            "qd_hinh",
            "tg_duong",
            "qd_duong",
            "diem_lt",
            "diem_mp",
            "diem_hinh",
            "diem_chuchi",
            "diem_duong",
            "ketluan",
            "sogiaycntn",
        )
        self.oto_tree = ttk.Treeview(
            table_frame, columns=cols, show="headings", selectmode="extended"
        )
        headers = {
            "stt": ("STT", 42, "center"),
            "match_status": ("Đối sánh DB", 105, "center"),
            "makh_db": ("Mã Khóa (DB)", 100, "center"),
            "madk_db": ("Mã ĐK (DB)", 155, "center"),
            "hoten": ("Họ và tên", 165, "w"),
            "ngaysinh": ("Ngày sinh", 85, "center"),
            "cccd": ("Số CCCD", 105, "center"),
            "khoa_file": ("Khóa (File)", 65, "center"),
            "hang": ("Hạng", 55, "center"),
            "tt_db": ("TT Hiện tại", 125, "w"),
            "tgbd": ("Ngày BĐ TT", 88, "center"),
            "tgkt": ("Ngày KT TT", 88, "center"),
            "ngay_htkh": ("Ngày cấp HTKH", 92, "center"),
            "tg_hinh": ("Giờ Hình", 68, "e"),
            "qd_hinh": ("KM Hình", 68, "e"),
            "tg_duong": ("Giờ Đường", 72, "e"),
            "qd_duong": ("KM Đường", 75, "e"),
            "diem_lt": ("Lý thuyết", 65, "center"),
            "diem_mp": ("Mô phỏng", 68, "center"),
            "diem_hinh": ("Sa hình", 60, "center"),
            "diem_chuchi": ("Chữ chi", 60, "center"),
            "diem_duong": ("Đ.Trường", 65, "center"),
            "ketluan": ("Kết luận", 65, "center"),
            "sogiaycntn": ("Số Giấy CNTN (Tự sinh)", 175, "center"),
        }
        for col, (text, width, anchor) in headers.items():
            self.oto_tree.heading(col, text=text)
            self.oto_tree.column(col, width=width, anchor=anchor)

        self.oto_tree.tag_configure("ready_row", background="#fff8e1")
        self.oto_tree.tag_configure("done_row", background="#e8f5e9")
        self.oto_tree.tag_configure("missing_row", background="#ffebee")

        vsb = ttk.Scrollbar(
            table_frame, orient="vertical", command=self.oto_tree.yview
        )
        hsb = ttk.Scrollbar(
            table_frame, orient="horizontal", command=self.oto_tree.xview
        )
        self.oto_tree.configure(yscrollcommand=vsb.set, xscrollcommand=hsb.set)

        self.oto_tree.grid(row=0, column=0, sticky="nsew")
        vsb.grid(row=0, column=1, sticky="ns")
        hsb.grid(row=1, column=0, sticky="ew")
        table_frame.rowconfigure(0, weight=1)
        table_frame.columnconfigure(0, weight=1)

        self.oto_tree.bind("<<TreeviewSelect>>", self._on_oto_tree_select)
        self.oto_tree.bind(
            "<Double-1>", lambda e: self.open_oto_preview_and_confirm_dialog()
        )

    def _on_toggle_oto_clock(self):
        if self.oto_use_live_clock_var.get():
            self.oto_ngay_sua_entry.configure(state="readonly")
            self.oto_ngay_sua_var.set(datetime.now().strftime("%d-%m-%Y %H:%M:%S"))
        else:
            self.oto_ngay_sua_entry.configure(state="normal")
            self.oto_ngay_sua_entry.focus_set()

    def _on_oto_tree_select(self, event=None):
        sel = self.oto_tree.selection()
        total_shown = len(self.oto_tree.get_children())
        self.oto_selection_count_var.set(
            f"Đang chọn: {len(sel)} / {total_shown} dòng hiển thị"
        )

    def browse_and_load_oto_file(self):
        file_path = filedialog.askopenfilename(
            title="Chọn File Excel / CSV Kết Quả Đào Tạo Ô Tô",
            filetypes=[
                ("Excel & CSV Files", "*.xlsx *.xls *.csv"),
                ("Excel Files (*.xlsx;*.xls)", "*.xlsx *.xls"),
                ("CSV Files (*.csv)", "*.csv"),
                ("All Files (*.*)", "*.*"),
            ],
        )
        if not file_path:
            return
        self.load_oto_file(file_path)

    def load_oto_file(self, file_path: str):
        try:
            self.status_var.set(f"Đang đọc file: {os.path.basename(file_path)}...")
            self.update_idletasks()

            raw_rows = read_tabular_file(file_path)
            parsed_items = []

            for r in raw_rows:
                if not r or len(r) < 18:
                    continue
                first_cell = str(r[0] or "").strip()
                cccd_cell = normalize_cccd(r[2])
                if (
                    not first_cell
                    or first_cell.lower() in ("họ và tên", "ho va ten", "stt")
                    or not cccd_cell
                ):
                    continue

                hoten = first_cell
                try:
                    ngaysinh_dt = parse_flexible_date(r[1])
                    ngaysinh_ui = ngaysinh_dt.strftime("%d-%m-%Y")
                except Exception:
                    ngaysinh_ui = str(r[1] or "").strip()

                khoa_file = str(r[3] or "").strip()
                hang_file = str(r[4] or "").strip().upper()
                kqtn_str = str(r[5] or "").strip()

                raw_tgbd = str(r[6] or "").strip()
                raw_tgkt = str(r[7] or "").strip()
                tgbd_dt = parse_flexible_date(r[6])
                tgkt_dt = parse_flexible_date(r[7])

                # Lưu cả giá trị gốc trên file (Raw) và giá trị sau khi làm tròn 1 chữ số thập phân
                raw_tg_hinh = str(r[8] or "").strip()
                raw_qd_hinh = str(r[9] or "").strip()
                raw_tg_duong = str(r[10] or "").strip()
                raw_qd_duong = str(r[11] or "").strip()
                raw_diem_lt = str(r[12] or "").strip()
                raw_diem_mp = str(r[13] or "").strip()
                raw_diem_hinh = str(r[14] or "").strip()
                raw_diem_chuchi = str(r[15] or "").strip()
                raw_diem_duong = str(r[16] or "").strip()

                tg_hinh = round_1_decimal(r[8])
                qd_hinh = round_1_decimal(r[9])
                tg_duong = round_1_decimal(r[10])
                qd_duong = round_1_decimal(r[11])

                diem_lt = round_1_decimal(r[12])
                diem_mp = round_1_decimal(r[13])
                diem_hinh = round_1_decimal(r[14])
                diem_chuchi = round_1_decimal(r[15])
                diem_duong = round_1_decimal(r[16])

                ketluan_str = str(
                    r[17] if len(r) > 17 and r[17] is not None else kqtn_str
                ).strip()
                is_pass = remove_vietnamese_accents(ketluan_str) in (
                    "dat",
                    "1",
                    "true",
                    "pass",
                )

                raw_ngay_htkh = (
                    str(r[18] or "").strip() if len(r) > 18 and r[18] is not None else ""
                )
                ngay_htkh_dt = None
                if raw_ngay_htkh != "":
                    ngay_htkh_dt = parse_flexible_date(r[18])

                parsed_items.append(
                    {
                        "HoVaTen_File": hoten,
                        "NgaySinh_UI": ngaysinh_ui,
                        "SoCCCD": cccd_cell,
                        "Khoa_File": khoa_file,
                        "Hang_File": hang_file,
                        # Giá trị gốc trên File để đối chiếu
                        "Raw_TGBatDau": raw_tgbd,
                        "Raw_TGKetThuc": raw_tgkt,
                        "Raw_NgayHTKH": raw_ngay_htkh,
                        "Raw_TGThucHanhHinh": raw_tg_hinh,
                        "Raw_QDThucHanhHinh": raw_qd_hinh,
                        "Raw_TGThucHanhDuong": raw_tg_duong,
                        "Raw_TongQDThucHanh": raw_qd_duong,
                        "Raw_DiemKQLyThuyet": raw_diem_lt,
                        "Raw_DiemKQMoPhong": raw_diem_mp,
                        "Raw_DiemKQHinh": raw_diem_hinh,
                        "Raw_DiemKQTienLui": raw_diem_chuchi,
                        "Raw_DiemKQThucHanh": raw_diem_duong,
                        "Raw_KetLuan": ketluan_str,
                        # Giá trị chuẩn hóa sau khi làm tròn 1 chữ số thập phân & định dạng chuẩn DB
                        "TGBatDau_UI": tgbd_dt.strftime("%d-%m-%Y"),
                        "TGBatDau_DB": tgbd_dt.strftime("%Y%m%d"),
                        "TGKetThuc_UI": tgkt_dt.strftime("%d-%m-%Y"),
                        "TGKetThuc_DB": tgkt_dt.strftime("%Y%m%d"),
                        "TGThucHanhHinh": tg_hinh,
                        "QDThucHanhHinh": qd_hinh,
                        "TGThucHanhDuong": tg_duong,
                        "TongQDThucHanh": qd_duong,
                        "DiemKQLyThuyet": diem_lt,
                        "DiemKQMoPhong": diem_mp,
                        "DiemKQHinh": diem_hinh,
                        "DiemKQTienLui": diem_chuchi,
                        "DiemKQThucHanh": diem_duong,
                        "IsPass": is_pass,
                        "KetLuan_UI": "Đạt" if is_pass else "Không đạt",
                        "NgayHTKH_UI": ngay_htkh_dt.strftime("%d-%m-%Y")
                        if ngay_htkh_dt
                        else "",
                        "NgayHTKH_DB": ngay_htkh_dt,
                        # Các trường đối sánh từ DB Ô tô
                        "Matched": False,
                        "MaDK_DB": "",
                        "MaKH_DB": "",
                        "HoVaTen_DB": "",
                        "HangGPLX_DB": "",
                        "HangDT_DB": "",
                        "TT_XuLy_DB": "",
                        "SoGiayCNTN_New": "",
                        "DB_Current": {},
                    }
                )

            if not parsed_items:
                messagebox.showwarning(
                    "Không tìm thấy dữ liệu hợp lệ",
                    "Không đọc được dòng học viên nào từ file đã chọn.\nVui lòng kiểm tra lại cấu trúc 19 cột của file mẫu!",
                )
                return

            self.oto_file_path_var.set(
                f"Đã tải file: {file_path} ({len(parsed_items)} học viên)"
            )
            self.oto_imported_rows = parsed_items
            self.rematch_oto_with_db()

        except Exception as e:
            messagebox.showerror(
                "Lỗi đọc file Excel / CSV",
                f"Không thể đọc file '{file_path}':\n{e}",
            )
            self.status_var.set("Lỗi đọc file Excel / CSV.")

    def rematch_oto_with_db(self):
        """Đối sánh danh sách học viên trong file với CSDL GPLX_CDB_CSDT_OTO và lấy dữ liệu hiện tại trong DB."""
        if not self.oto_imported_rows:
            return

        try:
            self.status_var.set(
                "Đang đối sánh học viên với CSDL Ô tô (GPLX_CDB_CSDT_OTO)..."
            )
            self.update_idletasks()

            conn = self._get_connection(_DB_OTO)
            cur = conn.cursor()
            cur.execute(
                """
                SELECT
                    h.MaDK,
                    h.MaKhoaHoc,
                    nlx.HoVaTen,
                    nlx.SoCMT,
                    h.HangGPLX,
                    h.HangDaoTao,
                    h.TT_XuLy,
                    h.KetLuanCSDT,
                    h.SoGiayCNTN,
                    h.TGBatDau,
                    h.TGKetThuc,
                    h.NgayRaQDTN,
                    h.TGThucHanhHinh,
                    h.QDThucHanhHinh,
                    h.TGThucHanhDuong,
                    h.TongQDThucHanh,
                    h.DiemKQLyThuyet,
                    h.DiemKQMoPhong,
                    h.DiemKQHinh,
                    h.DiemKQTienLui,
                    h.DiemKQThucHanh,
                    h.NgaySua
                FROM dbo.NguoiLX_HoSo h
                JOIN dbo.NguoiLX nlx ON nlx.MaDK = h.MaDK
                ORDER BY h.NgayTao DESC
                """
            )
            db_records = cur.fetchall()
            conn.close()

            by_cccd = {}
            for rec in db_records:
                socmt_db = rec[3]
                norm_c = normalize_cccd(socmt_db)
                raw_c = str(socmt_db or "").strip()
                for key in {norm_c, raw_c}:
                    if key:
                        by_cccd.setdefault(key, []).append(rec)

            matched_count = 0
            ready_to_update = 0

            for idx, item in enumerate(self.oto_imported_rows, 1):
                item["RowID"] = f"ROW_{idx}"
                c_key = item["SoCCCD"]
                candidates = by_cccd.get(c_key, [])

                chosen = None
                if len(candidates) == 1:
                    chosen = candidates[0]
                elif len(candidates) > 1:
                    h_file = item["Hang_File"].replace(".", "")
                    for cand in candidates:
                        h_db = (cand[5] or cand[4] or "").replace(".", "").upper()
                        if h_db == h_file or (
                            h_file == "B01" and h_db in ("B01", "B11")
                        ):
                            chosen = cand
                            break
                    if not chosen:
                        chosen = candidates[0]

                if chosen:
                    (
                        madk,
                        makh,
                        hoten_db,
                        socmt_db,
                        hang_gplx,
                        hang_dt,
                        tt_xuly,
                        db_ketluan,
                        db_cntn,
                        db_tgbd,
                        db_tgkt,
                        db_qdtn,
                        db_tghinh,
                        db_qdhinh,
                        db_tgduong,
                        db_tongqd,
                        db_lt,
                        db_mp,
                        db_hinh,
                        db_tienlui,
                        db_th,
                        db_ngaysua,
                    ) = chosen

                    item["Matched"] = True
                    item["MaDK_DB"] = madk
                    item["MaKH_DB"] = makh or ""
                    item["HoVaTen_DB"] = hoten_db or ""
                    item["HangGPLX_DB"] = hang_gplx or ""
                    item["HangDT_DB"] = hang_dt or ""
                    item["TT_XuLy_DB"] = str(tt_xuly or "")

                    suffix = get_default_suffix(hang_gplx, hang_dt or item["Hang_File"])
                    item["SoGiayCNTN_New"] = (
                        f"{madk}{suffix}" if item["IsPass"] else ""
                    )

                    item["DB_Current"] = {
                        "TT_XuLy": str(tt_xuly or ""),
                        "KetLuanCSDT": db_ketluan,
                        "SoGiayCNTN": db_cntn or "",
                        "TGBatDau": db_tgbd or "",
                        "TGKetThuc": db_tgkt or "",
                        "NgayRaQDTN": db_qdtn.strftime("%d-%m-%Y")
                        if isinstance(db_qdtn, datetime)
                        else "",
                        "TGThucHanhHinh": db_tghinh,
                        "QDThucHanhHinh": db_qdhinh,
                        "TGThucHanhDuong": db_tgduong,
                        "TongQDThucHanh": db_tongqd,
                        "DiemKQLyThuyet": db_lt,
                        "DiemKQMoPhong": db_mp,
                        "DiemKQHinh": db_hinh,
                        "DiemKQTienLui": db_tienlui,
                        "DiemKQThucHanh": db_th,
                        "NgaySua": db_ngaysua.strftime("%d-%m-%Y %H:%M:%S")
                        if isinstance(db_ngaysua, datetime)
                        else "",
                    }

                    matched_count += 1
                    if str(tt_xuly or "") not in ("13", "16", "17"):
                        ready_to_update += 1
                else:
                    item["Matched"] = False
                    item["MaDK_DB"] = ""
                    item["MaKH_DB"] = ""
                    item["HoVaTen_DB"] = ""
                    item["HangGPLX_DB"] = ""
                    item["HangDT_DB"] = ""
                    item["TT_XuLy_DB"] = ""
                    item["SoGiayCNTN_New"] = ""
                    item["DB_Current"] = {}

            missing_count = len(self.oto_imported_rows) - matched_count
            self.oto_summary_var.set(
                f"📊 KẾT QUẢ ĐỐI SÁNH: Tổng {len(self.oto_imported_rows)} HV trong file  |  "
                f"✅ Khớp CSDL Ô tô: {matched_count} HV (Chưa duyệt BC2: {ready_to_update} HV)  |  "
                f"❌ Không tìm thấy: {missing_count} HV  |  "
                f"(Mẹo: Bấm đúp vào học viên bất kỳ hoặc bấm nút 'Kiểm tra dữ liệu mẫu & Xác nhận' để xem chi tiết từng cột)"
            )
            self.refresh_oto_table()
            self.status_var.set(
                f"Đã đối sánh xong {matched_count}/{len(self.oto_imported_rows)} học viên với CSDL Ô tô."
            )
        except Exception as e:
            messagebox.showerror(
                "Lỗi đối sánh CSDL Ô tô",
                f"Không thể truy vấn CSDL Ô tô (GPLX_CDB_CSDT_OTO):\n{e}",
            )

    def refresh_oto_table(self):
        for iid in self.oto_tree.get_children():
            self.oto_tree.delete(iid)

        flt = self.oto_filter_var.get()
        search_q = self.oto_search_var.get().strip()

        idx = 0
        for item in self.oto_imported_rows:
            matched = item["Matched"]
            tt_db = item["TT_XuLy_DB"]

            if flt == "Khớp CSDL & Chưa duyệt BC2 (Sẵn sàng cập nhật)":
                if not matched or tt_db in ("13", "16", "17"):
                    continue
            elif flt == "Khớp CSDL (Tất cả)" and not matched:
                continue
            elif flt == "Không tìm thấy trong CSDL Ô tô" and matched:
                continue

            if search_q and not is_fuzzy_name_match(
                search_q,
                item["HoVaTen_File"],
                item["MaDK_DB"],
                item["SoCCCD"],
            ):
                continue

            idx += 1
            if not matched:
                match_str = "❌ Chưa có"
                tt_label = "Không tìm thấy"
                tag = "missing_row"
            else:
                match_str = "✅ Khớp DB"
                tt_label = TRANG_THAI_NAMES.get(tt_db, tt_db)
                tag = (
                    "done_row"
                    if tt_db in ("09", "11", "12", "13", "16")
                    else "ready_row"
                )

            self.oto_tree.insert(
                "",
                "end",
                iid=item["RowID"],
                values=(
                    idx,
                    match_str,
                    item["MaKH_DB"],
                    item["MaDK_DB"],
                    item["HoVaTen_File"],
                    item["NgaySinh_UI"],
                    item["SoCCCD"],
                    item["Khoa_File"],
                    item["Hang_File"],
                    tt_label,
                    item["TGBatDau_UI"],
                    item["TGKetThuc_UI"],
                    item["NgayHTKH_UI"],
                    fmt_1_decimal(item["TGThucHanhHinh"]),
                    fmt_1_decimal(item["QDThucHanhHinh"]),
                    fmt_1_decimal(item["TGThucHanhDuong"]),
                    fmt_1_decimal(item["TongQDThucHanh"]),
                    fmt_1_decimal(item["DiemKQLyThuyet"]),
                    fmt_1_decimal(item["DiemKQMoPhong"]),
                    fmt_1_decimal(item["DiemKQHinh"]),
                    fmt_1_decimal(item["DiemKQTienLui"]),
                    fmt_1_decimal(item["DiemKQThucHanh"]),
                    item["KetLuan_UI"],
                    item["SoGiayCNTN_New"],
                ),
                tags=(tag,),
            )

        self._on_oto_tree_select()

    def oto_select_all_matched(self):
        row_map = {r["RowID"]: r for r in self.oto_imported_rows}
        to_sel = [
            iid
            for iid in self.oto_tree.get_children()
            if row_map.get(iid, {}).get("Matched")
        ]
        self.oto_tree.selection_set(to_sel)
        self._on_oto_tree_select()

    def oto_deselect_all(self):
        self.oto_tree.selection_remove(self.oto_tree.selection())
        self._on_oto_tree_select()

    def oto_select_ungraduated(self):
        row_map = {r["RowID"]: r for r in self.oto_imported_rows}
        to_sel = [
            iid
            for iid in self.oto_tree.get_children()
            if row_map.get(iid, {}).get("Matched")
            and row_map.get(iid, {}).get("TT_XuLy_DB")
            not in ("09", "11", "12", "13", "16", "17")
        ]
        self.oto_tree.selection_set(to_sel)
        self._on_oto_tree_select()

    # ==========================================================================
    # CỬA SỔ KIỂM TRA DỮ LIỆU MẪU & XÁC NHẬN TRƯỚC KHI CẬP NHẬT HTKH Ô TÔ
    # ==========================================================================
    def _prepare_oto_planned_records(self):
        """Chuẩn bị dữ liệu và thời gian NgaySua dự kiến cho các học viên Ô tô đang chọn."""
        selected_iids = list(self.oto_tree.selection())
        if not selected_iids:
            messagebox.showwarning(
                "Chưa chọn học viên",
                "Vui lòng chọn ít nhất 1 học viên trong bảng (hoặc bấm 'Chọn tất cả HV khớp DB' / 'Chọn các HV Chưa Đạt TN') để thực hiện!",
            )
            return None, None

        row_map = {r["RowID"]: r for r in self.oto_imported_rows}
        valid_items = [
            row_map[iid]
            for iid in selected_iids
            if iid in row_map and row_map[iid].get("Matched")
        ]
        unmatched_selected = len(selected_iids) - len(valid_items)

        if not valid_items:
            messagebox.showwarning(
                "Không có học viên khớp CSDL",
                "Các dòng bạn đang chọn chưa tìm thấy hồ sơ khớp trong CSDL Ô tô!",
            )
            return None, None

        try:
            base_time = self._parse_clock_input(
                self.oto_use_live_clock_var.get(), self.oto_ngay_sua_var.get()
            )
        except ValueError as err:
            messagebox.showerror("Sai định dạng Ngày sửa", str(err))
            return None, None

        try:
            min_d = float(self.oto_min_delay_var.get().strip())
            max_d = float(self.oto_max_delay_var.get().strip())
            if min_d < 0 or max_d < min_d:
                raise ValueError
        except ValueError:
            messagebox.showerror(
                "Sai thông số",
                "Giãn cách giây NgaySua phải là số hợp lệ (VD: 3.1 đến 5.6)!",
            )
            return None, None

        cur_time = base_time
        planned_records = []
        already_bc2_count = 0
        for idx, item in enumerate(valid_items):
            if idx > 0:
                step_sec = random.uniform(min_d, max_d)
                cur_time = cur_time + timedelta(seconds=step_sec)
                cur_time = cur_time.replace(
                    microsecond=random.randint(100, 950) * 1000
                )
            planned_copy = dict(item)
            planned_copy["Planned_NgaySua"] = cur_time
            planned_copy["Planned_NgaySua_UI"] = cur_time.strftime("%d-%m-%Y %H:%M:%S")
            tt_cur = item.get("TT_XuLy_DB", "")
            if tt_cur in ("90", "13", "14"):
                planned_copy["New_TT_XuLy"] = tt_cur
                already_bc2_count += 1
            else:
                planned_copy["New_TT_XuLy"] = "09" if item["IsPass"] else "10"
            planned_records.append(planned_copy)

        meta = {
            "unmatched_selected": unmatched_selected,
            "already_bc2_count": already_bc2_count,
            "min_d": min_d,
            "max_d": max_d,
        }
        return planned_records, meta

    def quick_update_oto_students(self):
        """Cập nhật nhanh HTKH cho các học viên Ô tô đang chọn kèm hộp thoại xác nhận trực tiếp."""
        planned_records, meta = self._prepare_oto_planned_records()
        if not planned_records:
            return

        warn_text = ""
        if meta["unmatched_selected"] > 0:
            warn_text += f"\n- Bỏ qua {meta['unmatched_selected']} dòng không khớp DB"
        if meta["already_bc2_count"] > 0:
            warn_text += f"\n- Có {meta['already_bc2_count']} HV đã ở TT='13' (sẽ giữ nguyên TT='13', chỉ cập nhật điểm/giờ TH)"

        msg = (
            f"Bạn có chắc chắn muốn CẬP NHẬT {len(planned_records)} học viên đã chọn vào CSDL Ô tô không?\n\n"
            f"• Số học viên sẽ cập nhật: {len(planned_records)} học viên{warn_text}\n"
            f"• Thời gian NgaySua: Bắt đầu từ {planned_records[0]['Planned_NgaySua_UI']} "
            f"đến {planned_records[-1]['Planned_NgaySua_UI']} (giãn cách {meta['min_d']}s – {meta['max_d']}s / HV)\n"
            f"• Tự động làm tròn 1 chữ số thập phân cho 9 cột điểm & giờ/km thực hành\n"
            f"• Tự sinh Số Giấy CNTN theo hạng và chuyển trạng thái sang Đạt TN (TT='09')\n\n"
            f"Bấm 'Yes' để tiến hành CẬP NHẬT NGAY vào CSDL Ô tô."
        )
        if messagebox.askyesno("Xác nhận cập nhật HTKH Ô tô", msg, icon="question"):
            self._execute_oto_db_update(planned_records)

    def open_oto_preview_and_confirm_dialog(self):
        """
        Mở cửa sổ Kiểm tra & Xác nhận chi tiết trước khi cập nhật vào DB Ô tô:
        - Hiển thị bảng đối chiếu từng cột trong DB của học viên mẫu (và cho phép bấm chọn bất kỳ HV nào để soi):
            1. Tên cột trong CSDL (NguoiLX_HoSo)
            2. Giá trị đang có trong DB (Trước cập nhật)
            3. Giá trị gốc trong File Excel/CSV
            4. Giá trị CHUẨN SẼ GHI VÀO DB (Sau làm tròn 1 số lẻ & chuẩn hóa ngày/hậu tố)
        - Hiển thị danh sách toàn bộ học viên sẽ được cập nhật kèm thời gian NgaySua dự kiến.
        - Nút Xác nhận cập nhật luôn được ghim cố định ở đáy cửa sổ để không bao giờ bị che khuất.
        """
        planned_records, meta = self._prepare_oto_planned_records()
        if not planned_records:
            return

        unmatched_selected = meta["unmatched_selected"]
        already_bc2_count = meta["already_bc2_count"]
        min_d = meta["min_d"]
        max_d = meta["max_d"]

        # Tạo cửa sổ Modal Kiểm tra & Xác nhận với kích thước tương thích mọi màn hình
        dlg = tk.Toplevel(self)
        dlg.title(
            "🔍 KIỂM TRA DỮ LIỆU MẪU & XÁC NHẬN TRƯỚC KHI CẬP NHẬT HTKH Ô TÔ"
        )
        scr_w = dlg.winfo_screenwidth()
        scr_h = dlg.winfo_screenheight()
        w = min(1260, max(920, scr_w - 60))
        h = min(730, max(520, scr_h - 90))
        x = max(0, (scr_w - w) // 2)
        y = max(0, (scr_h - h) // 2)
        dlg.geometry(f"{w}x{h}+{x}+{y}")
        dlg.minsize(min(900, scr_w - 40), min(480, scr_h - 60))
        dlg.transient(self.winfo_toplevel())
        dlg.grab_set()

        # NÚT XÁC NHẬN HOẶC HỦY BỎ (GHIM CỐ ĐỊNH Ở ĐÁY CỬA SỔ - SIDE="BOTTOM")
        btn_frame = ttk.Frame(dlg, padding=(12, 10))
        btn_frame.pack(side="bottom", fill="x")

        ttk.Button(
            btn_frame,
            text="❌ Hủy bỏ / Đóng",
            command=dlg.destroy,
        ).pack(side="right", padx=(8, 0))

        def confirm_and_execute():
            dlg.destroy()
            self._execute_oto_db_update(planned_records)

        ttk.Button(
            btn_frame,
            text=f"✅ XÁC NHẬN DỮ LIỆU CHÍNH XÁC & CẬP NHẬT {len(planned_records)} HỌC VIÊN VÀO DB Ô TÔ",
            command=confirm_and_execute,
        ).pack(side="right", padx=(0, 8))

        # Khung thông báo tổng quan kiểm tra
        summary_frame = ttk.LabelFrame(
            dlg,
            text=" 1. Tổng Quan Kiểm Tra Trước Khi Cập Nhật (GPLX_CDB_CSDT_OTO) ",
            padding=(12, 6),
        )
        summary_frame.pack(side="top", fill="x", padx=10, pady=(6, 2))

        warn_text = ""
        if unmatched_selected > 0:
            warn_text += f"  |  ⚠️ Đã bỏ qua {unmatched_selected} dòng không khớp DB"
        if already_bc2_count > 0:
            warn_text += f"  |  ℹ️ Có {already_bc2_count} HV đã ở TT='13' (sẽ giữ nguyên TT='13', chỉ cập nhật điểm/giờ TH)"

        ttk.Label(
            summary_frame,
            text=(
                f"• Số học viên hợp lệ sẽ cập nhật: {len(planned_records)} học viên{warn_text}\n"
                f"• Thời gian NgaySua dự kiến: Bắt đầu từ {planned_records[0]['Planned_NgaySua_UI']} "
                f"đến {planned_records[-1]['Planned_NgaySua_UI']} (giãn cách {min_d}s – {max_d}s / HV)\n"
                f"👉 Hướng dẫn: Bấm vào bất kỳ học viên nào ở bảng bên dưới để kiểm tra chi tiết từng cột dữ liệu sẽ ghi vào DB ở khung giữa!"
            ),
            foreground="#0d47a1",
            font=("Segoe UI", 9, "bold"),
            justify="left",
        ).pack(anchor="w")

        # Khung 2: Bảng đối chiếu chi tiết 1 học viên mẫu (Before vs Raw File vs After DB)
        detail_frame = ttk.LabelFrame(
            dlg,
            text=" 2. Chi Tiết Dữ Liệu Mẫu Sẽ Ghi Vào Bảng dbo.NguoiLX_HoSo (Bấm chọn HV bên dưới để xem từng người) ",
            padding=(10, 6),
        )
        detail_frame.pack(side="top", fill="both", expand=True, padx=10, pady=2)

        self.preview_student_title_var = tk.StringVar()
        ttk.Label(
            detail_frame,
            textvariable=self.preview_student_title_var,
            foreground="#b71c1c",
            font=("Segoe UI", 10, "bold"),
        ).pack(anchor="w", pady=(0, 4))

        d_cols = ("stt", "db_col", "desc", "db_before", "file_raw", "db_after", "note")
        detail_tree = ttk.Treeview(
            detail_frame, columns=d_cols, show="headings", height=12
        )
        d_headers = {
            "stt": ("#", 35, "center"),
            "db_col": ("Cột trong DB (NguoiLX_HoSo)", 175, "w"),
            "desc": ("Ý nghĩa trên phần mềm", 195, "w"),
            "db_before": ("Giá trị đang có trong DB", 190, "center"),
            "file_raw": ("Giá trị gốc trong File Excel/CSV", 210, "center"),
            "db_after": ("GIÁ TRỊ SẼ CẬP NHẬT VÀO DB", 220, "center"),
            "note": ("Quy tắc chuẩn hóa / Làm tròn", 195, "w"),
        }
        for col, (text, width, anchor) in d_headers.items():
            detail_tree.heading(col, text=text)
            detail_tree.column(col, width=width, anchor=anchor)

        detail_tree.tag_configure("changed_row", background="#e8f5e9")
        detail_tree.tag_configure("key_row", background="#e3f2fd")

        d_vsb = ttk.Scrollbar(
            detail_frame, orient="vertical", command=detail_tree.yview
        )
        detail_tree.configure(yscrollcommand=d_vsb.set)
        detail_tree.pack(side="left", fill="both", expand=True)
        d_vsb.pack(side="right", fill="y")

        # Khung 3: Danh sách toàn bộ N học viên sẽ cập nhật
        list_frame = ttk.LabelFrame(
            dlg,
            text=f" 3. Danh Sách {len(planned_records)} Học Viên Sẽ Được Cập Nhật (Bấm vào dòng bất kỳ để soi chi tiết ở Khung 2) ",
            padding=(10, 6),
        )
        list_frame.pack(fill="both", expand=True, padx=10, pady=4)

        l_cols = (
            "stt",
            "makh",
            "madk",
            "hoten",
            "cccd",
            "hang",
            "tt_new",
            "sogiaycntn",
            "tgbd_db",
            "tgkt_db",
            "qdtn_db",
            "tg_hinh",
            "qd_hinh",
            "tg_duong",
            "qd_duong",
            "lt",
            "mp",
            "hinh",
            "chuchi",
            "duong",
            "ngaysua",
        )
        list_tree = ttk.Treeview(
            list_frame, columns=l_cols, show="headings", selectmode="browse", height=7
        )
        l_headers = {
            "stt": ("STT", 40, "center"),
            "makh": ("Mã Khóa", 95, "center"),
            "madk": ("Mã ĐK", 150, "center"),
            "hoten": ("Họ và tên", 155, "w"),
            "cccd": ("Số CCCD", 100, "center"),
            "hang": ("Hạng", 50, "center"),
            "tt_new": ("TT Mới", 60, "center"),
            "sogiaycntn": ("Số Giấy CNTN", 165, "center"),
            "tgbd_db": ("TGBatDau (DB)", 90, "center"),
            "tgkt_db": ("TGKetThuc (DB)", 95, "center"),
            "qdtn_db": ("NgayRaQDTN", 85, "center"),
            "tg_hinh": ("Giờ Hình", 62, "e"),
            "qd_hinh": ("KM Hình", 62, "e"),
            "tg_duong": ("Giờ Đường", 68, "e"),
            "qd_duong": ("KM Đường", 68, "e"),
            "lt": ("LT", 45, "center"),
            "mp": ("MP", 45, "center"),
            "hinh": ("Hình", 48, "center"),
            "chuchi": ("C.Chi", 48, "center"),
            "duong": ("Đ.Tr", 48, "center"),
            "ngaysua": ("NgaySua dự kiến", 135, "center"),
        }
        for col, (text, width, anchor) in l_headers.items():
            list_tree.heading(col, text=text)
            list_tree.column(col, width=width, anchor=anchor)

        l_vsb = ttk.Scrollbar(list_frame, orient="vertical", command=list_tree.yview)
        l_hsb = ttk.Scrollbar(
            list_frame, orient="horizontal", command=list_tree.xview
        )
        list_tree.configure(yscrollcommand=l_vsb.set, xscrollcommand=l_hsb.set)
        list_tree.grid(row=0, column=0, sticky="nsew")
        l_vsb.grid(row=0, column=1, sticky="ns")
        l_hsb.grid(row=1, column=0, sticky="ew")
        list_frame.rowconfigure(0, weight=1)
        list_frame.columnconfigure(0, weight=1)

        planned_map = {}
        for idx, rec in enumerate(planned_records, 1):
            iid = f"PLAN_{idx}"
            planned_map[iid] = rec
            list_tree.insert(
                "",
                "end",
                iid=iid,
                values=(
                    idx,
                    rec["MaKH_DB"],
                    rec["MaDK_DB"],
                    rec["HoVaTen_File"],
                    rec["SoCCCD"],
                    rec["Hang_File"],
                    rec["New_TT_XuLy"],
                    rec["SoGiayCNTN_New"],
                    rec["TGBatDau_DB"],
                    rec["TGKetThuc_DB"],
                    rec["NgayHTKH_DB"].strftime("%Y-%m-%d")
                    if rec["NgayHTKH_DB"]
                    else "NULL",
                    fmt_1_decimal(rec["TGThucHanhHinh"]),
                    fmt_1_decimal(rec["QDThucHanhHinh"]),
                    fmt_1_decimal(rec["TGThucHanhDuong"]),
                    fmt_1_decimal(rec["TongQDThucHanh"]),
                    fmt_1_decimal(rec["DiemKQLyThuyet"]),
                    fmt_1_decimal(rec["DiemKQMoPhong"]),
                    fmt_1_decimal(rec["DiemKQHinh"]),
                    fmt_1_decimal(rec["DiemKQTienLui"]),
                    fmt_1_decimal(rec["DiemKQThucHanh"]),
                    rec["Planned_NgaySua_UI"],
                ),
            )

        def show_student_detail(rec):
            for item in detail_tree.get_children():
                detail_tree.delete(item)

            self.preview_student_title_var.set(
                f"👤 Đang xem dữ liệu mẫu của học viên: {rec['HoVaTen_File']}  |  "
                f"CCCD: {rec['SoCCCD']}  |  Mã ĐK: {rec['MaDK_DB']}  |  "
                f"Mã Khóa DB: {rec['MaKH_DB']} (Khóa file: {rec['Khoa_File']} - Hạng {rec['Hang_File']})"
            )

            cur_db = rec.get("DB_Current", {})
            tt_before = cur_db.get("TT_XuLy", "")
            tt_before_str = TRANG_THAI_NAMES.get(tt_before, tt_before or "NULL")
            tt_after = rec["New_TT_XuLy"]
            tt_after_str = TRANG_THAI_NAMES.get(tt_after, tt_after)

            kl_before = cur_db.get("KetLuanCSDT")
            kl_before_str = (
                "1 (Đạt)"
                if kl_before is True or kl_before == 1
                else ("0 (K.Đạt)" if kl_before is False or kl_before == 0 else "NULL")
            )
            kl_after_str = "1 (True - Đạt)" if rec["IsPass"] else "0 (False - K.Đạt)"

            qdtn_after_db = (
                rec["NgayHTKH_DB"].strftime("%Y-%m-%d 00:00:00")
                if rec["NgayHTKH_DB"] and rec["IsPass"]
                else "NULL"
            )

            comparison_rows = [
                (
                    1,
                    "MaDK / MaKhoaHoc",
                    "Mã đăng ký & Mã khóa học",
                    f"{rec['MaDK_DB']} ({rec['MaKH_DB']})",
                    f"CCCD: {rec['SoCCCD']} ({rec['Khoa_File']})",
                    f"{rec['MaDK_DB']} ({rec['MaKH_DB']})",
                    "Khóa chính đối sánh (WHERE)",
                    "key_row",
                ),
                (
                    2,
                    "TT_XuLy",
                    "Trạng thái xử lý hồ sơ",
                    tt_before_str,
                    rec["Raw_KetLuan"],
                    tt_after_str,
                    "Chuyển sang '09' (Đạt TN)",
                    "changed_row",
                ),
                (
                    3,
                    "KetLuanCSDT",
                    "Kết luận của CSĐT (bit)",
                    kl_before_str,
                    rec["Raw_KetLuan"],
                    kl_after_str,
                    "Đạt = 1 | Không đạt = 0",
                    "changed_row",
                ),
                (
                    4,
                    "SoGiayCNTN",
                    "Số Giấy chứng nhận TN",
                    cur_db.get("SoGiayCNTN") or "NULL",
                    f"(Tự sinh theo hạng {rec['Hang_File']})",
                    rec["SoGiayCNTN_New"] or "''",
                    "Mặc định <MaDK>-B hoặc -C1",
                    "changed_row",
                ),
                (
                    5,
                    "TGBatDau",
                    "Ngày bắt đầu thực tế (varchar(8))",
                    cur_db.get("TGBatDau") or "NULL",
                    f"{rec['Raw_TGBatDau']} (UI: {rec['TGBatDau_UI']})",
                    f"'{rec['TGBatDau_DB']}'",
                    "Chuẩn DB: YYYYMMDD",
                    "changed_row",
                ),
                (
                    6,
                    "TGKetThuc",
                    "Ngày kết thúc thực tế (varchar(8))",
                    cur_db.get("TGKetThuc") or "NULL",
                    f"{rec['Raw_TGKetThuc']} (UI: {rec['TGKetThuc_UI']})",
                    f"'{rec['TGKetThuc_DB']}'",
                    "Chuẩn DB: YYYYMMDD",
                    "changed_row",
                ),
                (
                    7,
                    "NgayRaQDTN",
                    "Ngày cấp HTKH / Ra QĐTN (datetime)",
                    cur_db.get("NgayRaQDTN") or "NULL",
                    f"{rec['Raw_NgayHTKH']} (UI: {rec['NgayHTKH_UI']})",
                    qdtn_after_db,
                    "Chuẩn DB: datetime",
                    "changed_row",
                ),
                (
                    8,
                    "TGThucHanhHinh",
                    "Thời gian TH hình (giờ)",
                    fmt_1_decimal(cur_db.get("TGThucHanhHinh")) or "NULL",
                    rec["Raw_TGThucHanhHinh"],
                    fmt_1_decimal(rec["TGThucHanhHinh"]),
                    "Làm tròn 1 chữ số sau dấu ,",
                    "changed_row",
                ),
                (
                    9,
                    "QDThucHanhHinh",
                    "Quãng đường TH hình (km)",
                    fmt_1_decimal(cur_db.get("QDThucHanhHinh")) or "NULL",
                    rec["Raw_QDThucHanhHinh"],
                    fmt_1_decimal(rec["QDThucHanhHinh"]),
                    "Làm tròn 1 chữ số sau dấu ,",
                    "changed_row",
                ),
                (
                    10,
                    "TGThucHanhDuong",
                    "Thời gian TH đường (giờ)",
                    fmt_1_decimal(cur_db.get("TGThucHanhDuong")) or "NULL",
                    rec["Raw_TGThucHanhDuong"],
                    fmt_1_decimal(rec["TGThucHanhDuong"]),
                    "Làm tròn 1 chữ số sau dấu ,",
                    "changed_row",
                ),
                (
                    11,
                    "TongQDThucHanh",
                    "Quãng đường TH đường (km)",
                    fmt_1_decimal(cur_db.get("TongQDThucHanh")) or "NULL",
                    rec["Raw_TongQDThucHanh"],
                    fmt_1_decimal(rec["TongQDThucHanh"]),
                    "Làm tròn 1 chữ số sau dấu ,",
                    "changed_row",
                ),
                (
                    12,
                    "DiemKQLyThuyet",
                    "Điểm kiểm tra Lý thuyết",
                    fmt_1_decimal(cur_db.get("DiemKQLyThuyet")) or "NULL",
                    rec["Raw_DiemKQLyThuyet"],
                    fmt_1_decimal(rec["DiemKQLyThuyet"]),
                    "Làm tròn 1 chữ số sau dấu ,",
                    "changed_row",
                ),
                (
                    13,
                    "DiemKQMoPhong",
                    "Điểm kiểm tra Mô phỏng",
                    fmt_1_decimal(cur_db.get("DiemKQMoPhong")) or "NULL",
                    rec["Raw_DiemKQMoPhong"],
                    fmt_1_decimal(rec["DiemKQMoPhong"]),
                    "Làm tròn 1 chữ số (.25/.75 -> .3/.8)",
                    "changed_row",
                ),
                (
                    14,
                    "DiemKQHinh",
                    "Điểm kiểm tra Sa hình",
                    fmt_1_decimal(cur_db.get("DiemKQHinh")) or "NULL",
                    rec["Raw_DiemKQHinh"],
                    fmt_1_decimal(rec["DiemKQHinh"]),
                    "Làm tròn 1 chữ số sau dấu ,",
                    "changed_row",
                ),
                (
                    15,
                    "DiemKQTienLui",
                    "Điểm kiểm tra Chữ chi (Tiến lùi)",
                    fmt_1_decimal(cur_db.get("DiemKQTienLui")) or "NULL",
                    rec["Raw_DiemKQTienLui"],
                    fmt_1_decimal(rec["DiemKQTienLui"]),
                    "Cột 'Chữ chi' -> DiemKQTienLui",
                    "changed_row",
                ),
                (
                    16,
                    "DiemKQThucHanh",
                    "Điểm kiểm tra Đường trường",
                    fmt_1_decimal(cur_db.get("DiemKQThucHanh")) or "NULL",
                    rec["Raw_DiemKQThucHanh"],
                    fmt_1_decimal(rec["DiemKQThucHanh"]),
                    "Làm tròn 1 chữ số sau dấu ,",
                    "changed_row",
                ),
                (
                    17,
                    "NgaySua",
                    "Thời điểm cập nhật (datetime)",
                    cur_db.get("NgaySua") or "NULL",
                    "(Theo đồng hồ / Giãn cách tự nhiên)",
                    rec["Planned_NgaySua_UI"],
                    f"Cách nhau {min_d}s – {max_d}s / HV",
                    "changed_row",
                ),
            ]

            for r_vals in comparison_rows:
                detail_tree.insert("", "end", values=r_vals[:7], tags=(r_vals[7],))

        def on_select_plan_row(event=None):
            sel = list_tree.selection()
            if sel and sel[0] in planned_map:
                show_student_detail(planned_map[sel[0]])

        list_tree.bind("<<TreeviewSelect>>", on_select_plan_row)
        first_iid = list_tree.get_children()[0]
        list_tree.selection_set(first_iid)
        show_student_detail(planned_map[first_iid])

    def _execute_oto_db_update(self, planned_records: list):
        """Thực thi ghi dữ liệu đã được người dùng kiểm tra & xác nhận vào GPLX_CDB_CSDT_OTO."""
        try:
            conn = self._get_connection(_DB_OTO)
            cur = conn.cursor()
            updated_count = 0

            for rec in planned_records:
                ket_luan = 1 if rec["IsPass"] else 0
                so_cntn = rec["SoGiayCNTN_New"] if rec["IsPass"] else ""
                ngay_qd = rec["NgayHTKH_DB"] if rec["IsPass"] else None
                cur_time = rec["Planned_NgaySua"]

                cur.execute(
                    """
                    UPDATE dbo.NguoiLX_HoSo
                    SET TGBatDau = ?,
                        TGKetThuc = ?,
                        KetLuanCSDT = ?,
                        DiemKQLyThuyet = ?,
                        DiemKQThucHanh = ?,
                        DiemKQMoPhong = ?,
                        DiemKQHinh = ?,
                        DiemKQTienLui = ?,
                        TGThucHanhDuong = ?,
                        TGThucHanhHinh = ?,
                        TongQDThucHanh = ?,
                        QDThucHanhHinh = ?,
                        SoGiayCNTN = ?,
                        NgayRaQDTN = ?,
                        NgaySua = ?,
                        TT_XuLy = CASE
                            WHEN TT_XuLy IN ('90', '13', '14') THEN TT_XuLy
                            WHEN ? = 1 THEN '09'
                            ELSE '10'
                        END
                    WHERE MaDK = ?
                    """,
                    (
                        rec["TGBatDau_DB"],
                        rec["TGKetThuc_DB"],
                        ket_luan,
                        rec["DiemKQLyThuyet"],
                        rec["DiemKQThucHanh"],
                        rec["DiemKQMoPhong"],
                        rec["DiemKQHinh"],
                        rec["DiemKQTienLui"],
                        rec["TGThucHanhDuong"],
                        rec["TGThucHanhHinh"],
                        rec["TongQDThucHanh"],
                        rec["QDThucHanhHinh"],
                        so_cntn,
                        ngay_qd,
                        cur_time,
                        ket_luan,
                        rec["MaDK_DB"],
                    ),
                )
                updated_count += cur.rowcount

            conn.commit()
            conn.close()

            messagebox.showinfo(
                "Cập nhật HTKH Ô tô thành công",
                f"Đã cập nhật thành công {updated_count}/{len(planned_records)} học viên Ô tô vào CSDL!\n"
                f"Thời gian NgaySua trải đều từ {planned_records[0]['Planned_NgaySua_UI']} "
                f"đến {planned_records[-1]['Planned_NgaySua_UI']}.",
            )
            self.rematch_oto_with_db()
        except Exception as e:
            messagebox.showerror(
                "Lỗi khi cập nhật Ô tô",
                f"Có lỗi xảy ra khi lưu vào CSDL Ô tô:\n{e}",
            )

    # ==========================================================================
    # TAB 3: CẬP NHẬT KẾT QUẢ TỐT NGHIỆP Ô TÔ CHO PHẦN MỀM CŨ (CSDL gplx_csdt)
    # ==========================================================================
    def _build_old_oto_tab(self):
        # 1. Khung Upload File & Chọn Sheet
        top_frame = ttk.LabelFrame(
            self.tab_old_oto,
            text=" 1. Upload File Excel KQTN_OLD & Đối Sánh CSDL Phần Mềm Cũ (gplx_csdt) ",
            padding=(12, 8),
        )
        top_frame.pack(fill="x", padx=8, pady=(8, 4))

        ttk.Button(
            top_frame,
            text="📂 Chọn File KQTN_OLD (Excel)...",
            command=self.browse_and_load_old_oto_file,
        ).grid(row=0, column=0, sticky="w", padx=(0, 8), pady=2)

        self.old_oto_file_path_var = tk.StringVar(
            value="Chưa chọn file. Hãy bấm 'Chọn File KQTN_OLD...' để tải dữ liệu."
        )
        ttk.Label(
            top_frame,
            textvariable=self.old_oto_file_path_var,
            foreground="#0d47a1",
            font=("Segoe UI", 9, "bold"),
        ).grid(row=0, column=1, sticky="w", padx=(0, 10), pady=2)

        ttk.Label(top_frame, text="Sheet:").grid(
            row=0, column=2, sticky="e", padx=(0, 4), pady=2
        )
        self.old_oto_sheet_var = tk.StringVar(value="")
        self.old_oto_sheet_cb = ttk.Combobox(
            top_frame,
            textvariable=self.old_oto_sheet_var,
            width=16,
            state="readonly",
        )
        self.old_oto_sheet_cb.grid(row=0, column=3, sticky="w", padx=(0, 10), pady=2)
        self.old_oto_sheet_cb.bind(
            "<<ComboboxSelected>>", self.on_old_oto_sheet_changed
        )

        ttk.Button(
            top_frame,
            text="🔄 Đối sánh lại với CSDL gplx_csdt",
            command=self.rematch_old_oto_with_db,
        ).grid(row=0, column=4, sticky="e", padx=(0, 4), pady=2)

        # Hàng 2: Tìm kiếm & Lọc
        ttk.Label(
            top_frame,
            text="🔎 Tìm kiếm HV (Tên/CCCD/Mã ĐK/Khóa):",
            style="Header.TLabel",
        ).grid(row=1, column=0, sticky="w", padx=(0, 6), pady=(8, 2))

        self.old_oto_search_var = tk.StringVar()
        self.old_oto_search_entry = ttk.Entry(
            top_frame,
            textvariable=self.old_oto_search_var,
            width=36,
            font=("Segoe UI", 10),
        )
        self.old_oto_search_entry.grid(
            row=1, column=1, sticky="w", padx=(0, 8), pady=(8, 2)
        )
        self.old_oto_search_entry.bind(
            "<KeyRelease>", lambda e: self.refresh_old_oto_table()
        )

        ttk.Button(
            top_frame,
            text="✖ Xóa tìm",
            command=lambda: (self.old_oto_search_var.set(""), self.refresh_old_oto_table()),
        ).grid(row=1, column=2, sticky="w", padx=(0, 8), pady=(8, 2))

        ttk.Label(top_frame, text="Lọc hiển thị:").grid(
            row=1, column=3, sticky="e", padx=(0, 4), pady=(8, 2)
        )
        self.old_oto_filter_var = tk.StringVar(value="Tất cả dòng trong file")
        self.old_oto_filter_cb = ttk.Combobox(
            top_frame,
            textvariable=self.old_oto_filter_var,
            width=36,
            state="readonly",
            values=[
                "Tất cả dòng trong file",
                "Khớp CSDL & Chưa tốt nghiệp (Sẵn sàng cập nhật)",
                "Khớp CSDL & Đã tốt nghiệp (TT='09')",
                "Khớp CSDL (Tất cả)",
                "Không tìm thấy trong CSDL gplx_csdt",
            ],
        )
        self.old_oto_filter_cb.grid(row=1, column=4, sticky="w", pady=(8, 2))
        self.old_oto_filter_cb.bind(
            "<<ComboboxSelected>>", lambda e: self.refresh_old_oto_table()
        )

        # Hàng 3: Thống kê đối sánh
        self.old_oto_summary_var = tk.StringVar(
            value="Quy tắc: Tự động đối sánh học viên Ô tô với CSDL gplx_csdt theo CCCD / Mã ĐK. Cập nhật Số sổ, Số QĐ, Số CNTN, Ngày QĐ, Ngày vào sổ, Ngày in giấy."
        )
        ttk.Label(
            top_frame,
            textvariable=self.old_oto_summary_var,
            foreground="#1565c0",
            font=("Segoe UI", 9, "bold"),
        ).grid(row=2, column=0, columnspan=5, sticky="w", pady=(6, 0))

        # 2. Khung Cấu hình Thời gian NgaySua & Tiền tố Số CNTN
        cfg_frame = ttk.LabelFrame(
            self.tab_old_oto,
            text=" 2. Cấu Hình Thời Gian Cập Nhật (NgaySua) & Tiền Tố Số CNTN (CSDL gplx_csdt) ",
            padding=(12, 6),
        )
        cfg_frame.pack(fill="x", padx=8, pady=4)

        ttk.Label(cfg_frame, text="Ngày sửa (dd-mm-yyyy HH:MM:SS):").grid(
            row=0, column=0, sticky="w", padx=(0, 6), pady=3
        )
        self.old_oto_ngay_sua_var = tk.StringVar(
            value=datetime.now().strftime("%d-%m-%Y %H:%M:%S")
        )
        self.old_oto_ngay_sua_entry = ttk.Entry(
            cfg_frame,
            textvariable=self.old_oto_ngay_sua_var,
            width=20,
            font=("Consolas", 10, "bold"),
            state="readonly",
        )
        self.old_oto_ngay_sua_entry.grid(
            row=0, column=1, sticky="w", padx=(0, 10), pady=3
        )

        self.old_oto_use_live_clock_var = tk.BooleanVar(value=True)
        ttk.Checkbutton(
            cfg_frame,
            text="Lấy thời điểm hiện tại theo đồng hồ (Bỏ tích để chọn/nhập ngày khác)",
            variable=self.old_oto_use_live_clock_var,
            command=self._on_toggle_old_oto_clock,
        ).grid(row=0, column=2, sticky="w", padx=(0, 16), pady=3)

        ttk.Label(cfg_frame, text="Giãn cách NgaySua:").grid(
            row=0, column=3, sticky="e", padx=(0, 6), pady=3
        )
        delay_box = ttk.Frame(cfg_frame)
        delay_box.grid(row=0, column=4, sticky="w", pady=3)
        self.old_oto_min_delay_var = tk.StringVar(value="3.1")
        self.old_oto_max_delay_var = tk.StringVar(value="5.6")
        ttk.Entry(delay_box, textvariable=self.old_oto_min_delay_var, width=5).pack(
            side="left"
        )
        ttk.Label(delay_box, text=" đến ").pack(side="left")
        ttk.Entry(delay_box, textvariable=self.old_oto_max_delay_var, width=5).pack(
            side="left"
        )
        ttk.Label(delay_box, text=" giây / HV").pack(side="left")

        # Hàng 1 của cfg_frame: Tùy chọn xử lý Số CNTN
        ttk.Label(cfg_frame, text="Xử lý Số CNTN:").grid(
            row=1, column=0, sticky="w", padx=(0, 6), pady=3
        )
        self.old_oto_mode_so_cntn_var = tk.StringVar(
            value="Tự động ghép tiền tố nếu chỉ có số (Khuyên dùng)"
        )
        self.old_oto_mode_so_cntn_cb = ttk.Combobox(
            cfg_frame,
            textvariable=self.old_oto_mode_so_cntn_var,
            width=38,
            state="readonly",
            values=[
                "Tự động ghép tiền tố nếu chỉ có số (Khuyên dùng)",
                "Giữ nguyên giá trị Số CNTN gốc trên file",
            ],
        )
        self.old_oto_mode_so_cntn_cb.grid(
            row=1, column=1, columnspan=2, sticky="w", padx=(0, 16), pady=3
        )
        self.old_oto_mode_so_cntn_cb.bind(
            "<<ComboboxSelected>>", self._on_old_oto_so_cntn_config_changed
        )

        ttk.Label(cfg_frame, text="Tiền tố tùy chỉnh:").grid(
            row=1, column=3, sticky="e", padx=(0, 6), pady=3
        )
        prefix_box = ttk.Frame(cfg_frame)
        prefix_box.grid(row=1, column=4, columnspan=2, sticky="w", pady=3)

        self.old_oto_prefix_var = tk.StringVar(value="")
        self.old_oto_prefix_entry = ttk.Entry(
            prefix_box,
            textvariable=self.old_oto_prefix_var,
            width=16,
            font=("Consolas", 9),
        )
        self.old_oto_prefix_entry.pack(side="left", padx=(0, 6))
        self.old_oto_prefix_entry.bind(
            "<KeyRelease>", self._on_old_oto_so_cntn_config_changed
        )

        ttk.Label(
            prefix_box,
            text="(Ghi đè nếu nhập, VD: 2026/B_K12 - để trống sẽ tự nhận diện)",
            foreground="#555555",
            font=("Segoe UI", 8),
        ).pack(side="left")

        # 3. Thanh công cụ Thao tác
        act_frame = ttk.Frame(self.tab_old_oto, padding=(8, 4))
        act_frame.pack(fill="x")

        ttk.Button(
            act_frame,
            text="☑️ Chọn tất cả HV khớp DB",
            command=self.old_oto_select_all_matched,
        ).pack(side="left", padx=(0, 6))

        ttk.Button(
            act_frame, text="🔲 Bỏ chọn tất cả", command=self.old_oto_deselect_all
        ).pack(side="left", padx=(0, 6))

        ttk.Button(
            act_frame,
            text="⚡ Chọn các HV Chưa Tốt Nghiệp (TT != '09')",
            command=self.old_oto_select_ungraduated,
        ).pack(side="left", padx=(0, 16))

        ttk.Button(
            act_frame,
            text="✅ CẬP NHẬT KQTN VÀO GPLX_CSDT (Các HV đang chọn)",
            command=self.quick_update_old_oto_students,
        ).pack(side="left", padx=(0, 8))

        ttk.Button(
            act_frame,
            text="🔍 Kiểm tra chi tiết & Đối chiếu từng cột...",
            command=self.open_old_oto_preview_and_confirm_dialog,
        ).pack(side="left", padx=(0, 10))

        self.old_oto_selection_count_var = tk.StringVar(value="Đang chọn: 0 học viên")
        ttk.Label(
            act_frame,
            textvariable=self.old_oto_selection_count_var,
            font=("Segoe UI", 9, "bold"),
            foreground="#2e7d32",
        ).pack(side="right")

        # 4. Bảng Treeview Danh sách học viên
        table_frame = ttk.Frame(self.tab_old_oto, padding=(8, 4))
        table_frame.pack(fill="both", expand=True)

        cols = (
            "STT",
            "TrangThai",
            "HoVaTen",
            "SoCCCD",
            "NgaySinh",
            "MaDK_DB",
            "TenKH_DB",
            "Hang_DB",
            "SoSoTN",
            "SoQD",
            "SoCNTN_File",
            "SoCNTN_DB",
            "NgayVaoSo",
            "NgayQD",
            "NgayInGiay",
            "TT_DB",
            "SoGiayCNTN_Current",
        )

        col_defs = [
            ("STT", "STT", 45, "center"),
            ("TrangThai", "Trạng thái đối sánh", 165, "center"),
            ("HoVaTen", "Họ và tên (File)", 160, "w"),
            ("SoCCCD", "Số CCCD/CMT", 110, "center"),
            ("NgaySinh", "Ngày sinh", 90, "center"),
            ("MaDK_DB", "Mã ĐK (DB gplx_csdt)", 155, "center"),
            ("TenKH_DB", "Khóa (DB)", 75, "center"),
            ("Hang_DB", "Hạng (DB)", 75, "center"),
            ("SoSoTN", "Số sổ", 60, "center"),
            ("SoQD", "Số QĐ (File)", 95, "center"),
            ("SoCNTN_File", "Số CNTN (File)", 125, "center"),
            ("SoCNTN_DB", "Số CNTN (Sẽ lưu DB)", 140, "center"),
            ("NgayVaoSo", "Ngày vào sổ", 90, "center"),
            ("NgayQD", "Ngày QĐ", 90, "center"),
            ("NgayInGiay", "Ngày in giấy", 90, "center"),
            ("TT_DB", "TT DB", 65, "center"),
            ("SoGiayCNTN_Current", "Số CNTN hiện tại (DB)", 140, "center"),
        ]

        self.old_oto_tree = ttk.Treeview(
            table_frame, columns=cols, show="headings", selectmode="extended"
        )
        for col_name, text, width, anchor in col_defs:
            self.old_oto_tree.heading(col_name, text=text)
            self.old_oto_tree.column(col_name, width=width, anchor=anchor)

        self.old_oto_tree.tag_configure("ready_row", background="#fff8e1")
        self.old_oto_tree.tag_configure("done_row", background="#e8f5e9")
        self.old_oto_tree.tag_configure("missing_row", background="#ffebee")

        vsb = ttk.Scrollbar(
            table_frame, orient="vertical", command=self.old_oto_tree.yview
        )
        hsb = ttk.Scrollbar(
            table_frame, orient="horizontal", command=self.old_oto_tree.xview
        )
        self.old_oto_tree.configure(yscrollcommand=vsb.set, xscrollcommand=hsb.set)

        self.old_oto_tree.grid(row=0, column=0, sticky="nsew")
        vsb.grid(row=0, column=1, sticky="ns")
        hsb.grid(row=1, column=0, sticky="ew")

        table_frame.rowconfigure(0, weight=1)
        table_frame.columnconfigure(0, weight=1)

        self.old_oto_tree.bind("<<TreeviewSelect>>", self._on_old_oto_tree_select)
        self.old_oto_tree.bind(
            "<Double-1>", lambda e: self.open_old_oto_preview_and_confirm_dialog()
        )

        self.old_oto_current_file_path = ""
        self.old_oto_prefix_patterns = {}

    def _on_toggle_old_oto_clock(self):
        if self.old_oto_use_live_clock_var.get():
            self.old_oto_ngay_sua_entry.configure(state="readonly")
            self.old_oto_ngay_sua_var.set(datetime.now().strftime("%d-%m-%Y %H:%M:%S"))
        else:
            self.old_oto_ngay_sua_entry.configure(state="normal")
            self.old_oto_ngay_sua_entry.focus_set()

    def _on_old_oto_tree_select(self, event=None):
        sel = self.old_oto_tree.selection()
        total_shown = len(self.old_oto_tree.get_children())
        self.old_oto_selection_count_var.set(
            f"Đang chọn: {len(sel)} / {total_shown} học viên"
        )

    def auto_load_default_old_oto_file(self):
        """Tự động kiểm tra file KQTN_OLD.xlsx trong thư mục dự án và nạp dữ liệu khi mở phần mềm."""
        base_dir = os.path.dirname(os.path.abspath(__file__))
        default_candidates = [
            os.path.join(base_dir, "KQTN_OLD.xlsx"),
            os.path.join(os.path.dirname(base_dir), "KQTN_OLD.xlsx"),
            r"E:\QuanLyTotNghiep_GPLX\QuanLyTotNghiep_GPLX\KQTN_OLD.xlsx",
            "KQTN_OLD.xlsx",
        ]
        for p in default_candidates:
            if os.path.exists(p):
                self.load_old_oto_file(p)
                break

    def browse_and_load_old_oto_file(self):
        file_path = filedialog.askopenfilename(
            title="Chọn file KQTN_OLD (Excel / CSV)",
            filetypes=[
                ("Excel Files (*.xlsx;*.xls)", "*.xlsx;*.xls"),
                ("CSV Files (*.csv)", "*.csv"),
                ("All Files (*.*)", "*.*"),
            ],
        )
        if not file_path:
            return
        self.load_old_oto_file(file_path)

    def load_old_oto_file(self, file_path: str, sheet_name: str = None):
        try:
            self.status_var.set(f"Đang đọc file: {os.path.basename(file_path)}...")
            self.update_idletasks()

            self.old_oto_current_file_path = file_path
            sheet_names = get_excel_sheet_names(file_path)
            self.old_oto_sheet_names = sheet_names
            self.old_oto_sheet_cb["values"] = sheet_names

            if not sheet_name or sheet_name not in sheet_names:
                sheet_name = sheet_names[0] if sheet_names else "Sheet1"
            self.old_oto_sheet_var.set(sheet_name)

            raw_rows = read_tabular_sheet(file_path, sheet_name)
            parsed_items = []

            for r in raw_rows:
                if not r or len(r) < 4:
                    continue
                first_cell = str(r[0] or "").strip()
                second_cell = str(r[1] or "").strip() if len(r) > 1 else ""
                cccd_cell = normalize_cccd(r[3] if len(r) > 3 else None)

                # Bỏ qua dòng tiêu đề
                if "mã" in first_cell.lower() and "đăng ký" in first_cell.lower():
                    continue
                if "họ" in second_cell.lower() and "tên" in second_cell.lower():
                    continue
                if not first_cell and not second_cell and not cccd_cell:
                    continue

                madk_file = first_cell
                hoten_file = second_cell

                ngaysinh_dt = safe_parse_date(r[2]) if len(r) > 2 else None
                ngaysinh_ui = (
                    ngaysinh_dt.strftime("%d-%m-%Y")
                    if ngaysinh_dt
                    else (str(r[2] or "").strip() if len(r) > 2 else "")
                )

                soso_file = normalize_so_so(r[4]) if len(r) > 4 else ""
                soqd_file = str(r[5] or "").strip() if len(r) > 5 and r[5] is not None else ""
                socntn_file = normalize_so_cntn(r[6]) if len(r) > 6 else ""

                ngay_vaoso_dt = safe_parse_date(r[7]) if len(r) > 7 else None
                ngay_vaoso_ui = ngay_vaoso_dt.strftime("%d-%m-%Y") if ngay_vaoso_dt else ""

                ngay_qd_dt = safe_parse_date(r[8]) if len(r) > 8 else None
                ngay_qd_ui = ngay_qd_dt.strftime("%d-%m-%Y") if ngay_qd_dt else ""

                ngay_ingiay_dt = safe_parse_date(r[9]) if len(r) > 9 else None
                ngay_ingiay_ui = ngay_ingiay_dt.strftime("%d-%m-%Y") if ngay_ingiay_dt else ""

                parsed_items.append(
                    {
                        "MaDK_File": madk_file,
                        "HoVaTen_File": hoten_file,
                        "NgaySinh_UI": ngaysinh_ui,
                        "NgaySinh_DT": ngaysinh_dt,
                        "SoCCCD": cccd_cell,
                        "SoSo_File": soso_file,
                        "SoQD_File": soqd_file,
                        "SoCNTN_File": socntn_file,
                        "NgayVaoSo_UI": ngay_vaoso_ui,
                        "NgayVaoSo_DT": ngay_vaoso_dt,
                        "NgayQD_UI": ngay_qd_ui,
                        "NgayQD_DT": ngay_qd_dt,
                        "NgayInGiay_UI": ngay_ingiay_ui,
                        "NgayInGiay_DT": ngay_ingiay_dt,
                        # Các trường đối sánh từ DB gplx_csdt
                        "Matched": False,
                        "MaDK_DB": "",
                        "HoVaTen_DB": "",
                        "SoCMT_DB": "",
                        "NgaySinh_DB": "",
                        "SoHoSo_DB": "",
                        "MaKhoaHoc_DB": "",
                        "TenKH_DB": "",
                        "HangGPLX_DB": "",
                        "HangDaoTao_DB": "",
                        "TT_XuLy_DB": "",
                        "TT_XuLy_Name_DB": "",
                        "SoGiayCNTN_DB": "",
                        "SoQDTN_DB": "",
                        "NgayRaQDTN_DB": None,
                        "SoSoTN_DB": "",
                        "NgayVaoSoTN_DB": None,
                        "NgayInGiayTN_DB": None,
                        "NgaySua_DB": None,
                        # Giá trị chuẩn bị cập nhật
                        "SoCNTN_New": socntn_file,
                        "SoSoTN_New": soso_file,
                        "SoQuyetDinhTN_New": soqd_file,
                        "NgayVaoSoTN_New": ngay_vaoso_dt,
                        "NgayRaQDTN_New": ngay_qd_dt,
                        "NgayInGiayTN_New": ngay_ingiay_dt,
                        "DB_Current": {},
                    }
                )

            if not parsed_items:
                messagebox.showwarning(
                    "Không tìm thấy dữ liệu hợp lệ",
                    f"Không đọc được dòng học viên nào từ Sheet '{sheet_name}' của file đã chọn!\nVui lòng kiểm tra lại cấu trúc file KQTN_OLD!",
                )
                return

            self.old_oto_file_path_var.set(
                f"Đã tải: {os.path.basename(file_path)} [{sheet_name}] ({len(parsed_items)} dòng)"
            )
            self.old_oto_imported_rows = parsed_items
            self.rematch_old_oto_with_db()

        except Exception as e:
            messagebox.showerror(
                "Lỗi đọc file KQTN_OLD",
                f"Không thể đọc file '{file_path}':\n{e}",
            )
            self.status_var.set("Lỗi đọc file KQTN_OLD.")

    def on_old_oto_sheet_changed(self, event=None):
        target_sheet = self.old_oto_sheet_var.get().strip()
        if not self.old_oto_current_file_path or not target_sheet:
            return
        self.load_old_oto_file(self.old_oto_current_file_path, target_sheet)

    def _calc_old_oto_so_cntn(self, raw_cntn: str, item: dict) -> str:
        """
        Tính toán Số CNTN sẽ ghi vào DB theo cấu hình của người dùng và thông tin học viên.
        """
        if not raw_cntn:
            return ""

        custom_prefix = self.old_oto_prefix_var.get().strip()
        if custom_prefix:
            if raw_cntn.isdigit():
                return f"{custom_prefix}{raw_cntn}"
            else:
                return raw_cntn

        mode = self.old_oto_mode_so_cntn_var.get()
        if "Giữ nguyên" in mode:
            return raw_cntn

        # Chế độ tự động ghép tiền tố
        if not raw_cntn.isdigit():
            return raw_cntn

        # Kiểm tra mẫu tiền tố đã tìm thấy trong file
        ten_kh = item.get("TenKH_DB") or ""
        pfx = self.old_oto_prefix_patterns.get(ten_kh)
        if pfx:
            return f"{pfx}{raw_cntn}"

        # Nếu không có mẫu trong file, sinh tiền tố chuẩn: {Năm}/{Hạng}_{Khóa}
        nam = 2026
        if item.get("NgayQD_DT"):
            nam = item["NgayQD_DT"].year
        hang = (
            item.get("HangDaoTao_DB")
            or item.get("HangGPLX_DB")
            or "B"
        ).replace(".", "")
        if ten_kh:
            return f"{nam}/{hang}_{ten_kh}{raw_cntn}"

        return raw_cntn

    def _on_old_oto_so_cntn_config_changed(self, event=None):
        """Cập nhật lại cột Số CNTN (Sẽ lưu DB) khi người dùng đổi chế độ hoặc gõ tiền tố."""
        if not self.old_oto_imported_rows:
            return
        for item in self.old_oto_imported_rows:
            item["SoCNTN_New"] = self._calc_old_oto_so_cntn(
                item.get("SoCNTN_File", ""), item
            )
        self.refresh_old_oto_table()

    def rematch_old_oto_with_db(self):
        """Đối sánh danh sách học viên trong file với CSDL phần mềm cũ (gplx_csdt)."""
        if not self.old_oto_imported_rows:
            return

        try:
            self.status_var.set("Đang đối sánh học viên với CSDL gplx_csdt...")
            self.update_idletasks()

            conn = self._get_connection(_DB_OLD_CSDT)
            cur = conn.cursor()

            cur.execute(
                """
                SELECT nl.MaDK, nl.HoVaTen, nl.NgaySinh, nl.SoCMT,
                       hs.SoHoSo, hs.MaKhoaHoc, kh.TenKH, hs.HangGPLX, hs.HangDaoTao,
                       hs.TT_XuLy, hs.SoGiayCNTN, hs.SoQuyetDinhTN, hs.NgayRaQDTN,
                       hs.SoSoTN, hs.NgayVaoSoTN, hs.NgayInGiayTN, hs.NgaySua
                FROM dbo.NguoiLX nl
                JOIN dbo.NguoiLX_HoSo hs ON nl.MaDK = hs.MaDK
                LEFT JOIN dbo.KhoaHoc kh ON hs.MaKhoaHoc = kh.MaKH
                WHERE hs.HangGPLX NOT IN ('A1', 'A2', 'A3', 'A4', 'A', 'A1m', 'Am')
                """
            )
            col_names = [col[0] for col in cur.description]
            db_records = [dict(zip(col_names, row)) for row in cur.fetchall()]
            conn.close()

            # Lập index tra cứu nhanh
            by_cccd = {}
            by_madk = {}
            for r in db_records:
                c = normalize_cccd(r.get("SoCMT"))
                if c:
                    by_cccd.setdefault(c, []).append(r)
                m = (r.get("MaDK") or "").strip()
                if m:
                    by_madk.setdefault(m, []).append(r)

            # Quét tìm mẫu tiền tố từ các dòng đã có trong file (VD: 2026/B_K12707 -> K12: 2026/B_K12)
            prefix_patterns = {}
            import re
            for item in self.old_oto_imported_rows:
                socntn = item.get("SoCNTN_File", "")
                if "/" in socntn or "_" in socntn:
                    m = re.match(r"^(.*?)(K\d+)(\d{3,4})$", socntn)
                    if m:
                        prefix_patterns[m.group(2)] = m.group(1) + m.group(2)
            self.old_oto_prefix_patterns = prefix_patterns

            matched_count = 0
            graduated_count = 0
            ungraduated_count = 0

            for idx, item in enumerate(self.old_oto_imported_rows, 1):
                item["RowID"] = f"ROW_{idx}"
                c_key = item["SoCCCD"]
                candidates = by_cccd.get(c_key, [])

                chosen = None
                if len(candidates) == 1:
                    chosen = candidates[0]
                elif len(candidates) > 1:
                    # Nếu có nhiều hơn 1 bản ghi khớp CCCD, so khớp theo Mã ĐK hoặc Họ tên
                    f_madk = item["MaDK_File"]
                    for cand in candidates:
                        if cand["MaDK"] == f_madk:
                            chosen = cand
                            break
                    if not chosen:
                        f_name_norm = remove_vietnamese_accents(item["HoVaTen_File"])
                        for cand in candidates:
                            db_name_norm = remove_vietnamese_accents(cand["HoVaTen"])
                            if f_name_norm and db_name_norm and f_name_norm == db_name_norm:
                                chosen = cand
                                break
                    if not chosen:
                        chosen = candidates[0]
                elif not candidates and item["MaDK_File"]:
                    cand_by_m = by_madk.get(item["MaDK_File"], [])
                    if cand_by_m:
                        chosen = cand_by_m[0]

                if chosen:
                    matched_count += 1
                    item["Matched"] = True
                    item["MaDK_DB"] = chosen["MaDK"]
                    item["HoVaTen_DB"] = chosen["HoVaTen"]
                    item["SoCMT_DB"] = chosen["SoCMT"]
                    item["NgaySinh_DB"] = chosen["NgaySinh"]
                    item["SoHoSo_DB"] = chosen["SoHoSo"]
                    item["MaKhoaHoc_DB"] = chosen["MaKhoaHoc"] or ""
                    item["TenKH_DB"] = chosen["TenKH"] or ""
                    item["HangGPLX_DB"] = chosen["HangGPLX"] or ""
                    item["HangDaoTao_DB"] = chosen["HangDaoTao"] or ""
                    item["TT_XuLy_DB"] = chosen["TT_XuLy"] or ""
                    item["TT_XuLy_Name_DB"] = TRANG_THAI_NAMES.get(
                        chosen["TT_XuLy"], chosen["TT_XuLy"] or ""
                    )
                    item["SoGiayCNTN_DB"] = chosen["SoGiayCNTN"] or ""
                    item["SoQDTN_DB"] = chosen["SoQuyetDinhTN"] or ""
                    item["NgayRaQDTN_DB"] = chosen["NgayRaQDTN"]
                    item["SoSoTN_DB"] = chosen["SoSoTN"] or ""
                    item["NgayVaoSoTN_DB"] = chosen["NgayVaoSoTN"]
                    item["NgayInGiayTN_DB"] = chosen["NgayInGiayTN"]
                    item["NgaySua_DB"] = chosen["NgaySua"]
                    item["DB_Current"] = chosen

                    if chosen["TT_XuLy"] == "09":
                        graduated_count += 1
                    else:
                        ungraduated_count += 1
                else:
                    item["Matched"] = False
                    item["MaDK_DB"] = item["MaDK_File"]
                    item["HoVaTen_DB"] = ""
                    item["SoCMT_DB"] = ""
                    item["TenKH_DB"] = ""
                    item["HangGPLX_DB"] = ""
                    item["HangDaoTao_DB"] = ""
                    item["TT_XuLy_DB"] = ""
                    item["TT_XuLy_Name_DB"] = ""
                    item["SoGiayCNTN_DB"] = ""
                    item["SoQDTN_DB"] = ""
                    item["NgayRaQDTN_DB"] = None
                    item["SoSoTN_DB"] = ""
                    item["NgayVaoSoTN_DB"] = None
                    item["NgayInGiayTN_DB"] = None
                    item["NgaySua_DB"] = None
                    item["DB_Current"] = {}

                # Tính toán Số CNTN sẽ ghi vào DB
                item["SoCNTN_New"] = self._calc_old_oto_so_cntn(
                    item.get("SoCNTN_File", ""), item
                )

            missing_count = len(self.old_oto_imported_rows) - matched_count
            self.old_oto_summary_var.set(
                f"📊 KẾT QUẢ ĐỐI SÁNH: Tổng {len(self.old_oto_imported_rows)} HV trong file  |  "
                f"Khớp CSDL: {matched_count} (Chưa TN: {ungraduated_count} | Đã TN '09': {graduated_count})  |  "
                f"Không tìm thấy: {missing_count}"
            )

            self.refresh_old_oto_table()
            self.status_var.set(
                f"Đã đối sánh xong {matched_count}/{len(self.old_oto_imported_rows)} học viên với CSDL gplx_csdt."
            )

        except Exception as e:
            messagebox.showerror(
                "Lỗi kết nối CSDL gplx_csdt",
                f"Không thể truy vấn CSDL phần mềm cũ (gplx_csdt):\n{e}",
            )
            self.status_var.set("Lỗi kết nối CSDL gplx_csdt.")

    def refresh_old_oto_table(self):
        """Làm mới dữ liệu hiển thị trên bảng Treeview của Tab 3."""
        for iid in self.old_oto_tree.get_children():
            self.old_oto_tree.delete(iid)

        flt = self.old_oto_filter_var.get()
        search_q = self.old_oto_search_var.get().strip()

        for item in self.old_oto_imported_rows:
            matched = item["Matched"]
            tt_db = item.get("TT_XuLy_DB", "")

            # Áp dụng bộ lọc combobox
            if flt == "Khớp CSDL & Chưa tốt nghiệp (Sẵn sàng cập nhật)":
                if not (matched and tt_db != "09"):
                    continue
            elif flt == "Khớp CSDL & Đã tốt nghiệp (TT='09')":
                if not (matched and tt_db == "09"):
                    continue
            elif flt == "Khớp CSDL (Tất cả)":
                if not matched:
                    continue
            elif flt == "Không tìm thấy trong CSDL gplx_csdt":
                if matched:
                    continue

            # Áp dụng ô tìm kiếm
            if search_q:
                combined_text = (
                    f"{item.get('HoVaTen_File', '')} "
                    f"{item.get('HoVaTen_DB', '')} "
                    f"{item.get('SoCCCD', '')} "
                    f"{item.get('MaDK_File', '')} "
                    f"{item.get('MaDK_DB', '')} "
                    f"{item.get('TenKH_DB', '')} "
                    f"{item.get('HangGPLX_DB', '')} "
                    f"{item.get('SoCNTN_File', '')} "
                    f"{item.get('SoQD_File', '')}"
                )
                if not is_fuzzy_name_match(search_q, combined_text):
                    continue

            # Xác định trạng thái & tag màu
            if not matched:
                status_text = "❌ Không thấy trong DB"
                tag = "missing_row"
            elif tt_db == "09":
                status_text = "✅ Đã có KQTN (TT='09')"
                tag = "done_row"
            else:
                status_text = f"🟢 Sẵn sàng ({tt_db})"
                tag = "ready_row"

            hang_db_str = ""
            if item.get("HangGPLX_DB") or item.get("HangDaoTao_DB"):
                hang_db_str = f"{item.get('HangGPLX_DB', '')}/{item.get('HangDaoTao_DB', '')}".strip("/")

            self.old_oto_tree.insert(
                "",
                "end",
                iid=item["RowID"],
                values=(
                    item["RowID"].replace("ROW_", ""),
                    status_text,
                    item.get("HoVaTen_File", ""),
                    item.get("SoCCCD", ""),
                    item.get("NgaySinh_UI", ""),
                    item.get("MaDK_DB", ""),
                    item.get("TenKH_DB", ""),
                    hang_db_str,
                    item.get("SoSo_File", ""),
                    item.get("SoQD_File", ""),
                    item.get("SoCNTN_File", ""),
                    item.get("SoCNTN_New", ""),
                    item.get("NgayVaoSo_UI", ""),
                    item.get("NgayQD_UI", ""),
                    item.get("NgayInGiay_UI", ""),
                    tt_db,
                    item.get("SoGiayCNTN_DB", ""),
                ),
                tags=(tag,),
            )

        self._on_old_oto_tree_select()

    def old_oto_select_all_matched(self):
        row_map = {r["RowID"]: r for r in self.old_oto_imported_rows}
        to_sel = [
            iid
            for iid in self.old_oto_tree.get_children()
            if iid in row_map and row_map[iid]["Matched"]
        ]
        self.old_oto_tree.selection_set(to_sel)
        self._on_old_oto_tree_select()

    def old_oto_deselect_all(self):
        self.old_oto_tree.selection_remove(self.old_oto_tree.selection())
        self._on_old_oto_tree_select()

    def old_oto_select_ungraduated(self):
        row_map = {r["RowID"]: r for r in self.old_oto_imported_rows}
        to_sel = [
            iid
            for iid in self.old_oto_tree.get_children()
            if iid in row_map
            and row_map[iid]["Matched"]
            and row_map[iid].get("TT_XuLy_DB") != "09"
        ]
        self.old_oto_tree.selection_set(to_sel)
        self._on_old_oto_tree_select()

    def _prepare_old_oto_planned_records(self):
        selected_iids = list(self.old_oto_tree.selection())
        if not selected_iids:
            messagebox.showwarning(
                "Chưa chọn học viên",
                "Vui lòng tích chọn ít nhất 1 học viên trên bảng để thao tác!",
            )
            return None, None

        row_map = {r["RowID"]: r for r in self.old_oto_imported_rows}
        valid_items = []
        for iid in selected_iids:
            item = row_map.get(iid)
            if item and item["Matched"]:
                valid_items.append(item)

        if not valid_items:
            messagebox.showwarning(
                "Không có học viên hợp lệ",
                "Tất cả các dòng được chọn đều không tìm thấy trong CSDL gplx_csdt!\nVui lòng chọn các học viên đã đối sánh thành công.",
            )
            return None, None

        try:
            base_time = self._parse_clock_input(
                self.old_oto_use_live_clock_var.get(),
                self.old_oto_ngay_sua_var.get(),
            )
        except Exception as e:
            messagebox.showerror(
                "Lỗi định dạng ngày sửa",
                f"Ngày sửa bắt đầu không hợp lệ:\n{e}",
            )
            return None, None

        try:
            min_d = float(self.old_oto_min_delay_var.get().strip())
            max_d = float(self.old_oto_max_delay_var.get().strip())
            if min_d < 0 or max_d < min_d:
                raise ValueError
        except Exception:
            min_d, max_d = 3.1, 5.6

        planned_records = []
        cur_time = base_time

        for idx, item in enumerate(valid_items):
            if idx > 0:
                step_sec = random.uniform(min_d, max_d)
                cur_time = cur_time + timedelta(seconds=step_sec)
                cur_time = cur_time.replace(
                    microsecond=random.randint(100, 950) * 1000
                )

            planned_records.append(
                {
                    "RowID": item["RowID"],
                    "Item": item,
                    "MaDK_DB": item["MaDK_DB"],
                    "HoVaTen": item.get("HoVaTen_DB") or item["HoVaTen_File"],
                    "SoCCCD": item["SoCCCD"],
                    "TenKH": item.get("TenKH_DB", ""),
                    "HangGPLX": item.get("HangGPLX_DB", ""),
                    "HangDaoTao": item.get("HangDaoTao_DB", ""),
                    "SoSoTN_New": item.get("SoSo_File", ""),
                    "NgayVaoSoTN_New": item.get("NgayVaoSo_DT"),
                    "SoQuyetDinhTN_New": item.get("SoQD_File", ""),
                    "NgayRaQDTN_New": item.get("NgayQD_DT"),
                    "SoGiayCNTN_New": item.get("SoCNTN_New", ""),
                    "NgayInGiayTN_New": item.get("NgayInGiay_DT"),
                    "TT_XuLy_Cur": item.get("TT_XuLy_DB", ""),
                    "TT_XuLy_New": "09",
                    "Planned_NgaySua": cur_time,
                    "Planned_NgaySua_UI": cur_time.strftime("%d-%m-%Y %H:%M:%S"),
                }
            )

        meta = {
            "TotalCount": len(planned_records),
            "StartTimeUI": planned_records[0]["Planned_NgaySua_UI"],
            "EndTimeUI": planned_records[-1]["Planned_NgaySua_UI"],
            "MinDelay": min_d,
            "MaxDelay": max_d,
        }
        return planned_records, meta

    def quick_update_old_oto_students(self):
        """Cập nhật nhanh KQTN vào CSDL gplx_csdt cho các học viên được chọn."""
        planned_records, meta = self._prepare_old_oto_planned_records()
        if not planned_records:
            return

        confirm_msg = (
            f"Bạn có chắc chắn muốn CẬP NHẬT KẾT QUẢ TỐT NGHIỆP vào CSDL gplx_csdt?\n\n"
            f"• Số lượng học viên: {meta['TotalCount']} học viên Ô tô\n"
            f"• Sheet nguồn: {self.old_oto_sheet_var.get()}\n"
            f"• Trạng thái sau lưu: TT_XuLy = '09' (Đạt tốt nghiệp, lưu TT_XuLy_Old)\n"
            f"• Thời gian NgaySua dự kiến: từ {meta['StartTimeUI']} đến {meta['EndTimeUI']}\n"
            f"  (Giãn cách ngẫu nhiên {meta['MinDelay']}s – {meta['MaxDelay']}s / HV)\n\n"
            f"Bấm 'Yes' để bắt đầu cập nhật ngay, hoặc 'No' để hủy."
        )
        if not messagebox.askyesno("Xác nhận cập nhật KQTN gplx_csdt", confirm_msg):
            return

        self._execute_old_oto_db_update(planned_records)

    def open_old_oto_preview_and_confirm_dialog(self):
        """Mở cửa sổ Dialog kiểm tra chi tiết từng cột trước khi lưu vào gplx_csdt."""
        planned_records, meta = self._prepare_old_oto_planned_records()
        if not planned_records:
            return

        preview_win = tk.Toplevel(self)
        preview_win.title(
            "Đối Chiếu Chi Tiết KQTN Trước Khi Cập Nhật (CSDL phần mềm cũ gplx_csdt)"
        )
        preview_win.geometry("1180x720")
        preview_win.minsize(980, 580)
        preview_win.transient(self.winfo_toplevel())
        preview_win.grab_set()

        # Tiêu đề & Tóm tắt
        top_info = ttk.Frame(preview_win, padding=(14, 10))
        top_info.pack(fill="x")
        ttk.Label(
            top_info,
            text=f"📋 BƯỚC ĐỐI CHIẾU & KIỂM TRA CHI TIẾT TRƯỚC KHI LƯU VÀO CSDL gplx_csdt ({meta['TotalCount']} HỌC VIÊN)",
            font=("Segoe UI", 11, "bold"),
            foreground="#0d47a1",
        ).pack(anchor="w")

        ttk.Label(
            top_info,
            text=(
                f"• Sheet: {self.old_oto_sheet_var.get()}  |  "
                f"Thời gian NgaySua: {meta['StartTimeUI']}  ➔  {meta['EndTimeUI']} "
                f"(Giãn cách {meta['MinDelay']}s – {meta['MaxDelay']}s/HV)"
            ),
            font=("Segoe UI", 9),
            foreground="#2e7d32",
        ).pack(anchor="w", pady=(2, 0))

        # Khung nội dung chính chia làm 2 phần (Trái: Danh sách, Phải: Bảng chi tiết)
        paned = ttk.PanedWindow(preview_win, orient="horizontal")
        paned.pack(fill="both", expand=True, padx=12, pady=6)

        left_frame = ttk.LabelFrame(
            paned, text=" Danh Sách Học Viên Cập Nhật ", padding=8
        )
        paned.add(left_frame, weight=1)

        cols_list = ("STT", "HoVaTen", "SoCCCD", "SoCNTN", "NgaySua")
        list_tree = ttk.Treeview(
            left_frame, columns=cols_list, show="headings", selectmode="browse"
        )
        list_tree.heading("STT", text="STT")
        list_tree.heading("HoVaTen", text="Họ và tên")
        list_tree.heading("SoCCCD", text="Số CCCD")
        list_tree.heading("SoCNTN", text="Số CNTN sẽ lưu")
        list_tree.heading("NgaySua", text="NgaySua dự kiến")

        list_tree.column("STT", width=40, anchor="center")
        list_tree.column("HoVaTen", width=140, anchor="w")
        list_tree.column("SoCCCD", width=95, anchor="center")
        list_tree.column("SoCNTN", width=120, anchor="center")
        list_tree.column("NgaySua", width=130, anchor="center")

        l_vsb = ttk.Scrollbar(
            left_frame, orient="vertical", command=list_tree.yview
        )
        list_tree.configure(yscrollcommand=l_vsb.set)
        list_tree.pack(side="left", fill="both", expand=True)
        l_vsb.pack(side="right", fill="y")

        # Khung phải: Chi tiết 1 học viên
        right_frame = ttk.LabelFrame(
            paned, text=" Bảng Đối Chiếu 14 Trường Thông Tin Của Học Viên Đang Chọn ", padding=8
        )
        paned.add(right_frame, weight=2)

        student_name_lbl = ttk.Label(
            right_frame, text="", font=("Segoe UI", 10, "bold"), foreground="#0d47a1"
        )
        student_name_lbl.pack(anchor="w", pady=(0, 6))

        cols_detail = ("Field", "DB_Val", "File_Val", "New_Val")
        detail_tree = ttk.Treeview(
            right_frame, columns=cols_detail, show="headings", selectmode="none"
        )
        detail_tree.heading("Field", text="Tên trường thông tin")
        detail_tree.heading("DB_Val", text="Hiện tại trong CSDL gplx_csdt")
        detail_tree.heading("File_Val", text="Giá trị trên file KQTN_OLD")
        detail_tree.heading("New_Val", text="Giá trị CHUẨN sẽ ghi vào DB")

        detail_tree.column("Field", width=190, anchor="w")
        detail_tree.column("DB_Val", width=200, anchor="center")
        detail_tree.column("File_Val", width=200, anchor="center")
        detail_tree.column("New_Val", width=210, anchor="center")

        detail_tree.tag_configure("diff_row", background="#fff9c4")
        detail_tree.tag_configure("same_row", background="#ffffff")
        detail_tree.tag_configure("key_row", background="#e8f5e9")

        d_vsb = ttk.Scrollbar(
            right_frame, orient="vertical", command=detail_tree.yview
        )
        detail_tree.configure(yscrollcommand=d_vsb.set)
        detail_tree.pack(side="left", fill="both", expand=True)
        d_vsb.pack(side="right", fill="y")

        # Đổ dữ liệu vào list_tree
        planned_map = {}
        for idx, rec in enumerate(planned_records, 1):
            iid = rec["RowID"]
            planned_map[iid] = rec
            list_tree.insert(
                "",
                "end",
                iid=iid,
                values=(
                    idx,
                    rec["HoVaTen"],
                    rec["SoCCCD"],
                    rec["SoGiayCNTN_New"],
                    rec["Planned_NgaySua_UI"],
                ),
            )

        def show_student_detail(rec):
            it = rec["Item"]
            cur_db = it.get("DB_Current", {})
            student_name_lbl.config(
                text=f"Học viên: {rec['HoVaTen']} | CCCD: {rec['SoCCCD']} | Mã ĐK DB: {rec['MaDK_DB']} | Khóa: {rec['TenKH']} ({rec['HangGPLX']})"
            )

            for ci in detail_tree.get_children():
                detail_tree.delete(ci)

            cur_tt = cur_db.get("TT_XuLy", "")
            cur_tt_name = TRANG_THAI_NAMES.get(cur_tt, cur_tt or "(Trống)")
            new_tt_name = "09 - Đạt tốt nghiệp"

            fields_map = [
                ("1. Mã đăng ký (MaDK)", cur_db.get("MaDK", ""), it.get("MaDK_File", ""), rec["MaDK_DB"]),
                ("2. Họ và tên", cur_db.get("HoVaTen", ""), it.get("HoVaTen_File", ""), rec["HoVaTen"]),
                ("3. Ngày sinh", cur_db.get("NgaySinh", ""), it.get("NgaySinh_UI", ""), it.get("NgaySinh_UI", "")),
                ("4. Số CCCD/CMT (SoCMT)", cur_db.get("SoCMT", ""), it.get("SoCCCD", ""), rec["SoCCCD"]),
                ("5. Khóa học (TenKH/MaKH)", f"{cur_db.get('TenKH', '')} ({cur_db.get('MaKhoaHoc', '')})", "-", f"{rec['TenKH']} ({rec['Item'].get('MaKhoaHoc_DB', '')})"),
                ("6. Hạng GPLX / Hạng ĐT", f"{cur_db.get('HangGPLX', '')} / {cur_db.get('HangDaoTao', '')}", "-", f"{rec['HangGPLX']} / {rec['HangDaoTao']}"),
                ("7. Trạng thái xử lý (TT_XuLy)", cur_tt_name, "Đạt tốt nghiệp", new_tt_name),
                ("8. Trạng thái cũ (TT_XuLy_Old)", cur_db.get("TT_XuLy_Old", "(Chưa có)"), "-", cur_tt if cur_tt != "09" else cur_db.get("TT_XuLy_Old", cur_tt)),
                ("9. Số sổ CNTN (SoSoTN)", cur_db.get("SoSoTN", ""), it.get("SoSo_File", ""), rec["SoSoTN_New"]),
                ("10. Ngày vào sổ CNTN (NgayVaoSoTN)", cur_db.get("NgayVaoSoTN").strftime("%d-%m-%Y") if cur_db.get("NgayVaoSoTN") else "", it.get("NgayVaoSo_UI", ""), rec["NgayVaoSoTN_New"].strftime("%d-%m-%Y") if rec["NgayVaoSoTN_New"] else ""),
                ("11. Số Quyết định TN (SoQuyetDinhTN)", cur_db.get("SoQuyetDinhTN", ""), it.get("SoQD_File", ""), rec["SoQuyetDinhTN_New"]),
                ("12. Ngày Quyết định TN (NgayRaQDTN)", cur_db.get("NgayRaQDTN").strftime("%d-%m-%Y") if cur_db.get("NgayRaQDTN") else "", it.get("NgayQD_UI", ""), rec["NgayRaQDTN_New"].strftime("%d-%m-%Y") if rec["NgayRaQDTN_New"] else ""),
                ("13. Số Giấy CNTN (SoGiayCNTN)", cur_db.get("SoGiayCNTN", ""), it.get("SoCNTN_File", ""), rec["SoGiayCNTN_New"]),
                ("14. Ngày in Giấy TN (NgayInGiayTN)", cur_db.get("NgayInGiayTN").strftime("%d-%m-%Y") if cur_db.get("NgayInGiayTN") else "", it.get("NgayInGiay_UI", ""), rec["NgayInGiayTN_New"].strftime("%d-%m-%Y") if rec["NgayInGiayTN_New"] else ""),
                ("15. Thời gian ghi nhận (NgaySua)", cur_db.get("NgaySua").strftime("%d-%m-%Y %H:%M:%S") if cur_db.get("NgaySua") else "", "-", rec["Planned_NgaySua_UI"]),
            ]

            for fname, dbv, fv, newv in fields_map:
                tag = "diff_row" if str(dbv).strip() != str(newv).strip() else "same_row"
                if "TT_XuLy" in fname or "SoGiayCNTN" in fname:
                    tag = "key_row"
                detail_tree.insert("", "end", values=(fname, dbv, fv, newv), tags=(tag,))

        def on_select_plan_row(event=None):
            sel = list_tree.selection()
            if sel and sel[0] in planned_map:
                show_student_detail(planned_map[sel[0]])

        list_tree.bind("<<TreeviewSelect>>", on_select_plan_row)
        first_iid = list_tree.get_children()[0]
        list_tree.selection_set(first_iid)
        show_student_detail(planned_map[first_iid])

        # Thanh nút bấm dưới cùng
        bot_bar = ttk.Frame(preview_win, padding=(12, 10))
        bot_bar.pack(fill="x")

        def do_confirm_save():
            if not messagebox.askyesno(
                "Xác nhận ghi CSDL",
                f"Bạn đã kiểm tra đối chiếu dữ liệu.\nChắc chắn ghi {meta['TotalCount']} học viên vào CSDL gplx_csdt?",
                parent=preview_win,
            ):
                return
            preview_win.destroy()
            self._execute_old_oto_db_update(planned_records)

        ttk.Button(
            bot_bar,
            text=f"✅ XÁC NHẬN LƯU VÀO CSDL GPLX_CSDT ({meta['TotalCount']} HỌC VIÊN)",
            command=do_confirm_save,
        ).pack(side="left", padx=(0, 10))

        ttk.Button(
            bot_bar,
            text="✖ Hủy / Đóng",
            command=preview_win.destroy,
        ).pack(side="left")

    def _execute_old_oto_db_update(self, planned_records: list):
        """Thực thi ghi dữ liệu KQTN đã được kiểm tra vào CSDL gplx_csdt."""
        try:
            conn = self._get_connection(_DB_OLD_CSDT)
            cur = conn.cursor()
            updated_count = 0

            for rec in planned_records:
                cur.execute(
                    """
                    UPDATE dbo.NguoiLX_HoSo
                    SET SoSoTN = ?,
                        NgayVaoSoTN = ?,
                        SoQuyetDinhTN = ?,
                        NgayRaQDTN = ?,
                        SoGiayCNTN = ?,
                        NgayInGiayTN = ?,
                        TT_XuLy_Old = CASE WHEN TT_XuLy <> '09' THEN TT_XuLy ELSE TT_XuLy_Old END,
                        TT_XuLy = CASE 
                            WHEN TT_XuLy IN ('11', '12', '13', '14', '16', '17') THEN TT_XuLy
                            ELSE '09'
                        END,
                        NgaySua = ?
                    WHERE MaDK = ?
                    """,
                    (
                        rec["SoSoTN_New"],
                        rec["NgayVaoSoTN_New"],
                        rec["SoQuyetDinhTN_New"],
                        rec["NgayRaQDTN_New"],
                        rec["SoGiayCNTN_New"],
                        rec["NgayInGiayTN_New"],
                        rec["Planned_NgaySua"],
                        rec["MaDK_DB"],
                    ),
                )
                updated_count += cur.rowcount

            conn.commit()
            conn.close()

            messagebox.showinfo(
                "Cập nhật KQTN Ô tô thành công",
                f"Đã cập nhật thành công {updated_count}/{len(planned_records)} học viên Ô tô vào CSDL gplx_csdt!\n"
                f"Thời gian NgaySua trải đều từ {planned_records[0]['Planned_NgaySua_UI']} "
                f"đến {planned_records[-1]['Planned_NgaySua_UI']}.",
            )
            self.rematch_old_oto_with_db()
        except Exception as e:
            messagebox.showerror(
                "Lỗi khi cập nhật gplx_csdt",
                f"Có lỗi xảy ra khi lưu vào CSDL phần mềm cũ (gplx_csdt):\n{e}",
            )


GraduationUpdaterApp = GraduationUpdaterPanel


if __name__ == "__main__":
    root = tk.Tk()
    root.title("Phần mềm Quản lý & Xét Tốt Nghiệp GPLX (Mô tô & Ô tô CDB / CSDT)")
    root.geometry("1360x820")
    panel = GraduationUpdaterPanel(root)
    panel.pack(fill="both", expand=True)
    root.mainloop()
