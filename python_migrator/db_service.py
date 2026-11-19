# -*- coding: utf-8 -*-
r"""
Backend xử lý CSDL SQL Server & Kết nối Trực tiếp Địa chỉ Ảnh Học viên
(Từ Phần mềm Mới CDB sang Phần mềm Cũ CSĐT - gplx_csdt)
- Không phụ thuộc đọc file XML: kết nối trực tiếp tới địa chỉ ảnh (DuongDanAnh / Ổ đĩa Máy chủ D:\ / UNC / URL).
- Tự động ánh xạ đường dẫn tương đối hoặc khác ký tự ổ đĩa từ CSDL sang ổ đĩa máy chủ đã kết nối.
- Đối chiếu ảnh trực tiếp 2 bên (MD5 + so khớp thị giác JP2/JPG), đồng bộ file ảnh và lưu lịch sử chuyển đổi.
"""

import base64
import datetime
import hashlib
import io
import json
import os
import re
import shutil
import urllib.request
import zipfile
from typing import Any, Callable, Dict, List, Optional, Tuple


def load_env_defaults(project_root: str) -> Dict[str, str]:
    """Đọc cấu hình SQL Server & đường dẫn ổ đĩa ảnh mặc định từ file .env (nếu có)."""
    env_path = os.path.join(project_root, ".env")
    defaults = {
        "server": "14.161.44.90",
        "port": "51433",
        "user": "sa",
        "password": "",
        "db_moto": "GPLX_CDB_CSDT_MOTO",
        "db_oto": "GPLX_CDB_CSDT_OTO",
        "db_dest": "gplx_csdt",
        "server_drive": "D:\\",
        "custom_src_img_dir": "",
        "custom_dest_img_dir": "",
    }
    if not os.path.exists(env_path):
        return defaults

    raw: Dict[str, str] = {}
    try:
        with open(env_path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                raw[k.strip()] = v.strip().strip('"').strip("'")
    except Exception:
        return defaults

    server_val = raw.get("CSDT_SQL_SERVER_NAME") or raw.get("DB_SERVER") or defaults["server"]
    port_val = raw.get("CSDT_SQL_PORT") or raw.get("DB_PORT") or defaults["port"]
    if "," in server_val:
        parts = server_val.split(",", 1)
        server_val = parts[0].strip()
        port_val = parts[1].strip()

    defaults["server"] = server_val
    defaults["port"] = port_val
    defaults["user"] = raw.get("CSDT_SQL_USERNAME") or raw.get("SQL_USERNAME") or raw.get("DB_USER") or defaults["user"]
    defaults["password"] = raw.get("CSDT_SQL_PASSWORD") or raw.get("SQL_PASSWORD") or raw.get("DB_PASSWORD") or defaults["password"]
    if raw.get("SERVER_IMAGE_DRIVE"):
        defaults["server_drive"] = raw["SERVER_IMAGE_DRIVE"]
    return defaults


class SqlConnectionWrapper:
    """
    Lớp kết nối SQL Server linh hoạt:
    Ưu tiên dùng `pymssql` hoặc `pyodbc` (tự động nhận diện driver trên Windows).
    """

    def __init__(self, server: str, port: str, user: str, password: str, database: str):
        self.server = server.strip()
        self.port = str(port).strip() or "1433"
        self.user = user.strip()
        self.password = password
        self.database = database.strip()
        self.conn = None
        self.driver_type = None  # "pymssql" | "pyodbc"

    def connect(self):
        errors = []
        # 1. Thử pymssql trước
        try:
            import pymssql  # type: ignore

            self.conn = pymssql.connect(
                server=self.server,
                port=int(self.port),
                user=self.user,
                password=self.password,
                database=self.database,
                charset="UTF-8",
                login_timeout=10,
            )
            self.driver_type = "pymssql"
            return self
        except ImportError:
            errors.append("Chưa cài pymssql")
        except Exception as e:
            errors.append(f"pymssql: {e}")

        # 2. Thử pyodbc
        try:
            import pyodbc  # type: ignore

            drivers = [d for d in pyodbc.drivers() if "SQL Server" in d]
            preferred = [
                "ODBC Driver 18 for SQL Server",
                "ODBC Driver 17 for SQL Server",
                "ODBC Driver 13 for SQL Server",
                "SQL Server Native Client 11.0",
                "SQL Server",
            ]
            chosen_driver = None
            for p in preferred:
                if p in drivers:
                    chosen_driver = p
                    break
            if not chosen_driver and drivers:
                chosen_driver = drivers[-1]
            if not chosen_driver:
                chosen_driver = "SQL Server"

            server_str = f"{self.server},{self.port}" if self.port else self.server
            conn_str = (
                f"DRIVER={{{chosen_driver}}};"
                f"SERVER={server_str};"
                f"DATABASE={self.database};"
                f"UID={self.user};"
                f"PWD={self.password};"
                f"TrustServerCertificate=yes;"
            )
            self.conn = pyodbc.connect(conn_str, timeout=10)
            self.driver_type = "pyodbc"
            return self
        except ImportError:
            errors.append("Chưa cài pyodbc")
        except Exception as e:
            errors.append(f"pyodbc: {e}")

        raise RuntimeError(
            f"Không thể kết nối CSDL [{self.database}] tại {self.server}:{self.port}.\n"
            f"Chi tiết: {' | '.join(errors)}\n"
            f"Vui lòng cài đặt: pip install pymssql (hoặc pyodbc)"
        )

    def query_dicts(self, sql_text: str, params: Tuple[Any, ...] = ()) -> List[Dict[str, Any]]:
        cur = self.conn.cursor()
        sql_prepared = self._prepare_sql(sql_text)
        cur.execute(sql_prepared, params)
        if not cur.description:
            return []
        cols = [col[0] for col in cur.description]
        rows = cur.fetchall()
        return [dict(zip(cols, row)) for row in rows]

    def execute_non_query(self, sql_text: str, params: Tuple[Any, ...] = (), commit: bool = True) -> int:
        cur = self.conn.cursor()
        sql_prepared = self._prepare_sql(sql_text)
        cur.execute(sql_prepared, params)
        affected = cur.rowcount
        if commit:
            self.conn.commit()
        return affected

    def commit(self):
        if self.conn:
            self.conn.commit()

    def rollback(self):
        if self.conn:
            self.conn.rollback()

    def close(self):
        if self.conn:
            try:
                self.conn.close()
            except Exception:
                pass
            self.conn = None

    def _prepare_sql(self, sql_text: str) -> str:
        """Chuyển placeholder `?` sang `%s` nếu đang dùng pymssql."""
        if self.driver_type == "pymssql":
            return sql_text.replace("?", "%s")
        return sql_text


def is_http_address(addr: str) -> bool:
    a = (addr or "").strip().lower()
    return a.startswith("http://") or a.startswith("https://")


def _decode_if_base64_payload(raw: bytes) -> bytes:
    """Phòng trường hợp file ảnh trên máy chủ lưu chuỗi Base64 thay vì binary thuần."""
    if not raw:
        return raw
    head = raw[:36].strip()
    if (
        head.startswith(b"AAAADGpQICA")
        or head.startswith(b"/9j/")
        or head.startswith(b"iVBORw0KGgo")
        or head.startswith(b"data:image/")
    ):
        try:
            txt = raw.decode("ascii", errors="ignore").strip()
            if "," in txt:
                txt = txt.split(",", 1)[1]
            decoded = base64.b64decode(txt)
            if decoded:
                return decoded
        except Exception:
            pass
    return raw


def read_student_image_bytes(address: str, timeout: int = 8) -> Optional[bytes]:
    """
    Kết nối trực tiếp tới địa chỉ ảnh của học viên và đọc dữ liệu ảnh:
    - Hỗ trợ đường dẫn file trên ổ đĩa máy chủ (D:\\..., \\\\Server\\D\\..., Z:\\...)
    - Hỗ trợ địa chỉ URL (http://..., https://..., kể cả link Google Drive)
    - Hỗ trợ định dạng .jp2 (JPEG2000), .jpg, .jpeg, .png, .bmp.
    """
    addr = (address or "").strip()
    if not addr:
        return None

    # 1. Nếu địa chỉ ảnh là URL HTTP/HTTPS
    if is_http_address(addr):
        fetch_url = addr
        if "drive.google.com" in addr:
            m = re.search(r"/d/([a-zA-Z0-9_-]+)", addr)
            if m:
                fetch_url = f"https://drive.google.com/uc?id={m.group(1)}&export=download"
        try:
            req = urllib.request.Request(
                fetch_url,
                headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"},
            )
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                data = resp.read()
                return _decode_if_base64_payload(data) if data else None
        except Exception:
            return None

    # 2. Nếu địa chỉ ảnh là đường dẫn file trên ổ đĩa / mạng LAN
    if not os.path.isfile(addr):
        return None
    try:
        with open(addr, "rb") as f:
            raw = f.read()
        if not raw:
            return None
        return _decode_if_base64_payload(raw)
    except Exception:
        return None


def _compute_bytes_signature(raw_bytes: Optional[bytes]) -> Tuple[str, Optional[bytes]]:
    """
    Trả về (md5_hex, tiny_rgb_thumb_bytes_24x24) để vừa so khớp chính xác byte-for-byte,
    vừa tính độ tương đồng hình ảnh trực quan (% giống nhau) giữa 2 phần mềm.
    """
    if not raw_bytes:
        return "", None
    md5_hex = hashlib.md5(raw_bytes).hexdigest()
    thumb_bytes = None
    try:
        from PIL import Image  # type: ignore

        img = Image.open(io.BytesIO(raw_bytes)).convert("RGB").resize((24, 24))
        thumb_bytes = img.tobytes()
    except Exception:
        pass
    return md5_hex, thumb_bytes


def _compute_visual_similarity_pct(thumb_a: Optional[bytes], thumb_b: Optional[bytes]) -> float:
    """Tính % giống nhau trực quan (0.0 -> 100.0) giữa 2 ảnh thu nhỏ 24x24 RGB."""
    if not thumb_a or not thumb_b or len(thumb_a) != len(thumb_b):
        return 0.0
    diff_sum = sum(abs(a - b) for a, b in zip(thumb_a, thumb_b))
    mean_diff = diff_sum / len(thumb_a)
    sim = max(0.0, 100.0 * (1.0 - (mean_diff / 255.0)))
    return round(sim, 1)


def _are_images_visually_same(thumb_a: Optional[bytes], thumb_b: Optional[bytes], tolerance: float = 12.0) -> bool:
    """So sánh độ lệch trung bình từng kênh màu trên ảnh thu nhỏ."""
    if not thumb_a or not thumb_b or len(thumb_a) != len(thumb_b):
        return False
    diff_sum = sum(abs(a - b) for a, b in zip(thumb_a, thumb_b))
    mean_diff = diff_sum / len(thumb_a)
    return mean_diff <= tolerance


def compare_two_image_bytes(src_bytes: Optional[bytes], dest_bytes: Optional[bytes]) -> Dict[str, Any]:
    """
    So sánh trực tiếp 2 mảng byte hình ảnh (PM Mới vs PM Cũ) và trả về:
    - is_same (bool): 2 ảnh có cùng là 1 hình hay không
    - exact_md5 (bool): trùng khớp hoàn toàn từng byte (MD5)
    - similarity_pct (float): % giống nhau (0.0 - 100.0)
    - src_md5, dest_md5 (str)
    - status_code, status_text, detail_text
    """
    if not src_bytes and not dest_bytes:
        return {
            "is_same": False,
            "exact_md5": False,
            "similarity_pct": 0.0,
            "src_md5": "",
            "dest_md5": "",
            "status_code": "MISSING_BOTH",
            "status_text": "❌ Thiếu ảnh cả 2 bên",
            "detail_text": "Không tìm thấy ảnh ở cả Phần mềm Mới và Phần mềm Cũ",
        }
    if src_bytes and not dest_bytes:
        s_md5 = hashlib.md5(src_bytes).hexdigest()
        return {
            "is_same": False,
            "exact_md5": False,
            "similarity_pct": 0.0,
            "src_md5": s_md5,
            "dest_md5": "",
            "status_code": "MISSING_DEST",
            "status_text": "❌ Thiếu ảnh PM Cũ",
            "detail_text": "Đã có ảnh bên PM Mới nhưng CHƯA CÓ ảnh bên PM Cũ",
        }
    if not src_bytes and dest_bytes:
        d_md5 = hashlib.md5(dest_bytes).hexdigest()
        return {
            "is_same": False,
            "exact_md5": False,
            "similarity_pct": 0.0,
            "src_md5": "",
            "dest_md5": d_md5,
            "status_code": "MISSING_SRC",
            "status_text": "ℹ️ Chỉ có ảnh PM Cũ",
            "detail_text": "Chỉ có ảnh bên PM Cũ, không tìm thấy ảnh gốc bên PM Mới",
        }

    src_md5, src_thumb = _compute_bytes_signature(src_bytes)
    dest_md5, dest_thumb = _compute_bytes_signature(dest_bytes)

    if src_md5 and src_md5 == dest_md5:
        return {
            "is_same": True,
            "exact_md5": True,
            "similarity_pct": 100.0,
            "src_md5": src_md5,
            "dest_md5": dest_md5,
            "status_code": "MATCH",
            "status_text": "✅ Giống nhau (100%)",
            "detail_text": "HAI ẢNH GIỐNG HỆT NHAU 100% (Trùng khớp hoàn toàn mã băm MD5 & điểm ảnh)",
        }

    sim_pct = _compute_visual_similarity_pct(src_thumb, dest_thumb)
    if _are_images_visually_same(src_thumb, dest_thumb):
        display_pct = max(96.0, sim_pct)
        return {
            "is_same": True,
            "exact_md5": False,
            "similarity_pct": display_pct,
            "src_md5": src_md5,
            "dest_md5": dest_md5,
            "status_code": "MATCH",
            "status_text": f"✅ Giống nhau ({display_pct}%)",
            "detail_text": f"HAI ẢNH GIỐNG NHAU ({display_pct}%) — Cùng một hình chân dung (khác định dạng nén JP2/JPG)",
        }

    return {
        "is_same": False,
        "exact_md5": False,
        "similarity_pct": sim_pct,
        "src_md5": src_md5,
        "dest_md5": dest_md5,
        "status_code": "MISMATCH",
        "status_text": f"⚠️ KHÁC NHAU ({sim_pct}%)",
        "detail_text": f"CẢNH BÁO: 2 HÌNH ẢNH KHÁC NHAU! (Độ giống chỉ đạt {sim_pct}%) — Vui lòng kiểm tra lại",
    }


class MigrationService:
    """
    Thực thi nghiệp vụ chuyển đổi dữ liệu và kết nối trực tiếp tới địa chỉ ảnh học viên
    giữa PM Mới (GPLX_CDB_CSDT_MOTO / OTO) và PM Cũ (gplx_csdt).
    """

    def __init__(self, db_config: Dict[str, str], project_root: str):
        self.db_config = db_config
        self.project_root = project_root

        # Ổ đĩa hoặc thư mục mạng gốc của máy chủ (mặc định D:\)
        raw_drv = (db_config.get("server_drive") or "D:\\").strip()
        if len(raw_drv) == 2 and raw_drv.endswith(":"):
            raw_drv += "\\"
        self.server_drive = raw_drv

        # Thư mục gốc ảnh tùy chọn (nếu người dùng chỉ định cụ thể)
        self.custom_src_img_dir = (db_config.get("custom_src_img_dir") or "").strip()
        self.custom_dest_img_dir = (db_config.get("custom_dest_img_dir") or "").strip()

        # Thư mục lưu trữ lịch sử & dữ liệu chi tiết các khóa học đã chuyển
        self.migrated_records_dir = os.path.join(project_root, "python_migrator", "migrated_records")
        os.makedirs(self.migrated_records_dir, exist_ok=True)
        self.history_file = os.path.join(self.migrated_records_dir, "migration_history.json")
        self.app_state_file = os.path.join(self.migrated_records_dir, "app_state.json")

    # ------------------------------------------------------------------
    # LƯU TRỮ TRẠNG THÁI ỨNG DỤNG & DỮ LIỆU ĐÃ CHUYỂN (PERSISTENCE)
    # ------------------------------------------------------------------
    def load_app_state(self) -> Dict[str, Any]:
        if not os.path.exists(self.app_state_file):
            return {}
        try:
            with open(self.app_state_file, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return {}

    def save_app_state(
        self,
        mappings: List[Dict[str, str]],
        mode: str = "oto",
        server_drive: str = "D:\\",
        custom_src_img_dir: str = "",
        custom_dest_img_dir: str = "",
    ):
        try:
            data = {
                "mappings": mappings,
                "mode": mode,
                "server_drive": server_drive,
                "custom_src_img_dir": custom_src_img_dir,
                "custom_dest_img_dir": custom_dest_img_dir,
                "updated_at": datetime.datetime.now().strftime("%d/%m/%Y %H:%M:%S"),
            }
            with open(self.app_state_file, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
        except Exception:
            pass

    def load_migration_history(self) -> List[Dict[str, Any]]:
        if not os.path.exists(self.history_file):
            return []
        try:
            with open(self.history_file, "r", encoding="utf-8") as f:
                data = json.load(f)
                return data if isinstance(data, list) else []
        except Exception:
            return []

    def _save_migration_history_list(self, history: List[Dict[str, Any]]):
        with open(self.history_file, "w", encoding="utf-8") as f:
            json.dump(history, f, ensure_ascii=False, indent=2)

    @staticmethod
    def _safe_filename(text: str) -> str:
        return re.sub(r"[^A-Za-z0-9_.-]", "_", text.strip())

    def save_migrated_course_snapshot(
        self,
        old_course: str,
        new_course: str,
        mode: str,
        students_records: List[Dict[str, Any]],
        stats: Dict[str, int],
        madk_changed: Optional[bool] = None,
    ) -> Dict[str, Any]:
        old_course = old_course.strip()
        new_course = new_course.strip()
        record_id = f"{old_course}__{new_course}"
        safe_id = self._safe_filename(record_id)
        detail_filename = f"{safe_id}.json"
        detail_path = os.path.join(self.migrated_records_dir, detail_filename)
        now_str = datetime.datetime.now().strftime("%d/%m/%Y %H:%M:%S")

        history = self.load_migration_history()
        existing_entry = next((item for item in history if item.get("record_id") == record_id), None)

        is_madk_changed = (
            madk_changed
            if madk_changed is not None
            else (bool(existing_entry.get("madk_changed")) if existing_entry else False)
        )
        madk_changed_at = (
            now_str
            if madk_changed is True
            else (existing_entry.get("madk_changed_at", "") if existing_entry else "")
        )

        meta_entry = {
            "record_id": record_id,
            "old_course": old_course,
            "new_course": new_course,
            "mode": mode,
            "migrated_at": now_str,
            "total_students": len(students_records),
            "new_count": stats.get("new_count", 0),
            "updated_count": stats.get("updated_count", 0),
            "copied_img_count": stats.get("copied_img_count", 0),
            "skipped_count": stats.get("skipped_count", 0),
            "fail_count": stats.get("fail_count", 0),
            "madk_changed": is_madk_changed,
            "madk_changed_at": madk_changed_at,
            "detail_file": detail_filename,
        }

        payload = {
            "meta": meta_entry,
            "students": students_records,
        }
        with open(detail_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)

        new_history = [meta_entry] + [item for item in history if item.get("record_id") != record_id]
        self._save_migration_history_list(new_history)
        return meta_entry

    def load_migrated_course_students(self, record_id: str) -> List[Dict[str, Any]]:
        safe_id = self._safe_filename(record_id)
        detail_path = os.path.join(self.migrated_records_dir, f"{safe_id}.json")
        if not os.path.exists(detail_path):
            return []
        try:
            with open(detail_path, "r", encoding="utf-8") as f:
                data = json.load(f)
                return data.get("students") or []
        except Exception:
            return []

    def delete_migration_record(self, record_id: str) -> bool:
        history = self.load_migration_history()
        new_history = [item for item in history if item.get("record_id") != record_id]
        self._save_migration_history_list(new_history)
        safe_id = self._safe_filename(record_id)
        detail_path = os.path.join(self.migrated_records_dir, f"{safe_id}.json")
        if os.path.exists(detail_path):
            try:
                os.remove(detail_path)
            except Exception:
                pass
        return True

    def snapshot_existing_course_pair(self, old_course: str, new_course: str, mode: str = "oto") -> Dict[str, Any]:
        old_course = old_course.strip()
        new_course = new_course.strip()
        if not old_course or not new_course:
            return {"success": False, "message": "Vui lòng chọn cả Mã Khóa Nguồn và Mã Khóa Đích."}

        cmp_res = self.compare_course_images(old_course, new_course, mode=mode)
        rows = cmp_res.get("rows") or []
        if not rows:
            return {"success": False, "message": f"Không tìm thấy dữ liệu học viên cho cặp khóa {old_course} ➔ {new_course}."}

        now_str = datetime.datetime.now().strftime("%d/%m/%Y %H:%M:%S")
        students_records: List[Dict[str, Any]] = []
        migrated_cnt = 0
        madk_standardized_cnt = 0

        for idx, r in enumerate(rows, 1):
            dob_val = r.get("dob")
            if isinstance(dob_val, (datetime.date, datetime.datetime)):
                dob_str = dob_val.strftime("%d/%m/%Y")
            else:
                dob_str = str(dob_val or "")[:10]

            src_madk = str(r.get("src_MaDK") or "").strip()
            dest_madk = str(r.get("dest_MaDK") or "").strip()
            has_dest = bool(dest_madk)
            if has_dest:
                migrated_cnt += 1
                if len(new_course) >= 3 and len(dest_madk) >= 6 and dest_madk[-6:-3] == new_course[-3:]:
                    madk_standardized_cnt += 1

            students_records.append(
                {
                    "stt": idx,
                    "HoVaTen": r.get("HoVaTen") or "",
                    "cccd": r.get("cccd") or "",
                    "dob": dob_str,
                    "hang": r.get("hang") or "",
                    "old_MaDK": src_madk,
                    "new_MaDK": dest_madk or re.sub(r"^79162", "79106", src_madk),
                    "old_course": old_course,
                    "new_course": new_course,
                    "src_path": r.get("src_path") or "",
                    "dest_path": r.get("dest_path") or "",
                    "action": "Đã có trên PM Cũ" if has_dest else "Chưa chuyển sang PM Cũ",
                    "migrated_at": now_str,
                }
            )

        is_madk_changed = migrated_cnt > 0 and madk_standardized_cnt >= (migrated_cnt // 2)
        meta = self.save_migrated_course_snapshot(
            old_course=old_course,
            new_course=new_course,
            mode=mode,
            students_records=students_records,
            stats={
                "new_count": migrated_cnt,
                "updated_count": 0,
                "copied_img_count": cmp_res["stats"].get("match", 0),
                "skipped_count": 0,
                "fail_count": cmp_res["stats"].get("not_migrated", 0),
            },
            madk_changed=is_madk_changed,
        )
        return {
            "success": True,
            "meta": meta,
            "message": f"Đã lưu dữ liệu khóa [{old_course} ➔ {new_course}] ({len(students_records)} học viên) vào Lịch sử!",
        }

    @staticmethod
    def export_migrated_record_excel(
        meta: Dict[str, Any],
        students: List[Dict[str, Any]],
        out_xlsx_path: str,
    ):
        """Xuất bảng đối chiếu dữ liệu học viên đã chuyển (kèm địa chỉ ảnh) ra file Excel."""
        import openpyxl  # type: ignore
        from openpyxl.styles import Alignment, Font, PatternFill  # type: ignore

        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "DuLieuDaChuyen"

        headers = [
            "STT",
            "Họ và tên",
            "Số CCCD",
            "Ngày sinh",
            "Hạng",
            "Khóa Nguồn (PM Mới)",
            "Mã ĐK Gốc (PM Mới)",
            "Khóa Đích (PM Cũ)",
            "Mã ĐK Mới (PM Cũ)",
            "Trạng thái chuyển",
            "Địa chỉ ảnh PM Mới",
            "Địa chỉ ảnh PM Cũ",
            "Thời gian lưu",
        ]
        ws.append(headers)
        header_fill = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
        for col_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=1, column=col_idx)
            cell.font = Font(bold=True, color="FFFFFF")
            cell.fill = header_fill
            cell.alignment = Alignment(horizontal="center", vertical="center")

        widths = [6, 26, 16, 13, 8, 18, 24, 18, 24, 18, 42, 42, 20]
        for i, w in enumerate(widths, 1):
            ws.column_dimensions[openpyxl.utils.get_column_letter(i)].width = w

        for idx, s in enumerate(students, 1):
            ws.append(
                [
                    idx,
                    s.get("HoVaTen") or "",
                    s.get("cccd") or "",
                    s.get("dob") or "",
                    s.get("hang") or "",
                    s.get("old_course") or meta.get("old_course") or "",
                    s.get("old_MaDK") or "",
                    s.get("new_course") or meta.get("new_course") or "",
                    s.get("new_MaDK") or "",
                    s.get("action") or "",
                    s.get("src_path") or "",
                    s.get("dest_path") or "",
                    s.get("migrated_at") or meta.get("migrated_at") or "",
                ]
            )

        wb.save(out_xlsx_path)

    # ------------------------------------------------------------------
    # KẾT NỐI SQL SERVER & ĐỊNH VỊ TRỰC TIẾP ĐỊA CHỈ ẢNH HỌC VIÊN
    # ------------------------------------------------------------------
    def _open_conn(self, database: str) -> SqlConnectionWrapper:
        conn = SqlConnectionWrapper(
            server=self.db_config["server"],
            port=self.db_config["port"],
            user=self.db_config["user"],
            password=self.db_config["password"],
            database=database,
        )
        return conn.connect()

    def _get_server_drive_roots(self) -> List[str]:
        """
        Danh sách đường dẫn gốc tới ổ đĩa chứa ảnh của máy chủ (VD: D:\\ hoặc \\\\ServerIP\\D).
        """
        roots: List[str] = []
        drv = (self.server_drive or "D:\\").strip()
        if len(drv) == 2 and drv.endswith(":"):
            drv += "\\"
        if drv:
            roots.append(drv)
        if drv.upper() != "D:\\":
            roots.append("D:\\")

        srv = (self.db_config.get("server") or "").strip()
        if srv and srv.lower() not in ("localhost", "127.0.0.1", "."):
            unc_d = f"\\\\{srv}\\D"
            if unc_d not in roots:
                roots.append(unc_d)

        existing = [r for r in roots if os.path.isdir(r)]
        return existing if existing else [drv or "D:\\"]

    def check_image_drive_status(self) -> Tuple[bool, str]:
        """Kiểm tra nhanh trạng thái kết nối tới ổ đĩa chứa ảnh học viên."""
        custom_dirs = [d for d in (self.custom_src_img_dir, self.custom_dest_img_dir) if d]
        for cd in custom_dirs:
            if os.path.isdir(cd):
                return True, f"✓ Thư mục ảnh: {cd}"

        drv = (self.server_drive or "D:\\").strip()
        if len(drv) == 2 and drv.endswith(":"):
            drv += "\\"
        if os.path.isdir(drv):
            anh_cm = os.path.join(drv, "GPLX_DATA", "GPLX_ANH", "CSDT", "ANH_CM")
            if os.path.isdir(anh_cm):
                return True, f"✓ Đã kết nối ổ ảnh {drv} (ANH_CM)"
            return True, f"✓ Đã kết nối ổ ảnh {drv}"

        srv = (self.db_config.get("server") or "").strip()
        if srv and srv.lower() not in ("localhost", "127.0.0.1", "."):
            unc_d = f"\\\\{srv}\\D"
            if os.path.isdir(unc_d):
                return True, f"✓ Đã kết nối mạng {unc_d}"

        return False, f"⚠️ Chưa thấy ổ ảnh {drv}"

    def test_connections(self, mode: str = "moto") -> Tuple[bool, str]:
        src_db = self.db_config["db_oto"] if mode == "oto" else self.db_config["db_moto"]
        dest_db = self.db_config["db_dest"]
        conn_src = None
        conn_dest = None
        try:
            conn_src = self._open_conn(src_db)
            conn_dest = self._open_conn(dest_db)
            drv_ok, drv_msg = self.check_image_drive_status()
            return (
                True,
                f"• SQL Server: Kết nối thành công Nguồn [{src_db}] & Đích [{dest_db}] ({conn_src.driver_type}).\n"
                f"• Địa chỉ ổ ảnh: {drv_msg}",
            )
        except Exception as e:
            return False, str(e)
        finally:
            if conn_src:
                conn_src.close()
            if conn_dest:
                conn_dest.close()

    def _map_address_candidates(self, raw_address: str, is_source: bool = True) -> List[str]:
        """
        Chuyển đổi địa chỉ ảnh `DuongDanAnh` lưu trong CSDL sang danh sách các địa chỉ thực tế
        trên ổ đĩa máy chủ (D:\\, UNC, hoặc thư mục ảnh tùy chỉnh).
        """
        p = (raw_address or "").strip()
        if not p:
            return []
        if is_http_address(p):
            return [p]

        p_win = p.replace("/", "\\")
        cands: List[str] = [p_win]

        # Bỏ ký tự ổ đĩa đầu (C:\, D:\, E:\, F:\) hoặc dấu \ ở đầu đường dẫn tương đối
        p_no_drive = re.sub(r"^[A-Za-z]:\\", "", p_win)
        if p_no_drive.startswith("\\\\"):
            # Nếu bản thân DuongDanAnh là UNC \\server\share\path -> tách phần sau share
            unc_parts = p_no_drive.lstrip("\\").split("\\", 2)
            p_rel = unc_parts[2] if len(unc_parts) >= 3 else ""
        else:
            p_rel = p_no_drive.lstrip("\\")

        p_upper = p_rel.upper()
        custom_root = self.custom_src_img_dir if is_source else self.custom_dest_img_dir
        if custom_root:
            cands.append(os.path.join(custom_root, os.path.basename(p_win)))
            if p_rel:
                cands.append(os.path.join(custom_root, p_rel))

        roots = self._get_server_drive_roots()
        for root in roots:
            if not p_rel:
                continue
            # 1. Ánh xạ trực tiếp sang ổ đĩa máy chủ (VD: D:\GPLX_DATA\...)
            cands.append(os.path.join(root, p_rel))

            # 2. Nếu đường dẫn tương đối chứa ANH_CM\...
            if "ANH_CM\\" in p_upper:
                idx = p_upper.find("ANH_CM\\")
                tail = p_rel[idx + len("ANH_CM\\") :]
                cands.append(os.path.join(root, "GPLX_DATA", "GPLX_ANH", "CSDT", "ANH_CM", tail))

            # 3. Nếu đường dẫn tương đối chứa CSDT\...
            if "CSDT\\" in p_upper:
                idx = p_upper.find("CSDT\\")
                tail = p_rel[idx + len("CSDT\\") :]
                cands.append(os.path.join(root, "GPLX_DATA", "GPLX_ANH", "CSDT", tail))
                cands.append(os.path.join(root, "GPLX", "CSDT", tail))

            # 4. Nếu đường dẫn tương đối nằm trong các thư mục ứng dụng FPT trên ổ D:\ của máy chủ
            fpt_app_dirs = [
                os.path.join(root, "FPT V5", "MOTO"),
                os.path.join(root, "FPT V5", "OTO"),
                os.path.join(root, "FPT V4 09-2026", "FPT V4 - MOTO 09-2026"),
                os.path.join(root, "FPT V4 09-2026", "FPT V4 - OTO 09-2026"),
                os.path.join(root, "FPT V4", "GPLX_CDB_CSDT_v1004_280826 - MOTO", "GPLX_CDB_CSDT_v1004_280826"),
                os.path.join(root, "FPT V4", "GPLX_CDB_CSDT_v1004_280826 - OTO", "GPLX_CDB_CSDT_v1004_280826"),
                os.path.join(root, "FPT NEW", "GPLX-CDB-CSDT-150626-V1003 - MOTO"),
                os.path.join(root, "FPT NEW", "GPLX-CDB-CSDT-150626-V1003 - OTO"),
                os.path.join(root, "FPT_GPLX", "GPLX_Update_v396"),
                os.path.join(root, "FPT_GPLX", "GPLX-CDB-CSDT-2502-v1002 - Moto"),
            ]
            for fb in fpt_app_dirs:
                cands.append(os.path.join(fb, p_rel))
                if "IMAGE_GPLX\\" in p_upper:
                    idx = p_upper.find("IMAGE_GPLX\\")
                    cands.append(os.path.join(fb, p_rel[idx:]))

        seen = set()
        uniq: List[str] = []
        for c in cands:
            norm = os.path.normpath(c)
            key = norm.lower()
            if key not in seen:
                seen.add(key)
                uniq.append(norm)
        return uniq

    def _build_course_disk_index(
        self,
        course_id: str,
        sample_db_paths: Optional[List[str]] = None,
        is_source: bool = True,
    ) -> Dict[str, str]:
        """
        Quét nhanh 1 lần (os.scandir) các thư mục chứa ảnh của khóa học trên ổ D:\\ máy chủ
        và thư mục cha của `DuongDanAnh` trong CSDL để tra cứu tức thì hàng trăm học viên qua mạng LAN.
        """
        roots = self._get_server_drive_roots()
        cid = (course_id or "").strip()
        course_variants: List[str] = []
        if cid:
            course_variants.append(cid)
            v1 = re.sub(r"^79162", "79106", cid)
            v2 = re.sub(r"^79106", "79162", cid)
            if v1 not in course_variants:
                course_variants.append(v1)
            if v2 not in course_variants:
                course_variants.append(v2)

        candidate_dirs: List[Tuple[str, bool]] = []  # (folder_path, is_shared_flat_dir)

        # 0. Thư mục tùy chỉnh của người dùng (nếu có)
        custom_root = self.custom_src_img_dir if is_source else self.custom_dest_img_dir
        if custom_root:
            for cv in course_variants:
                candidate_dirs.append((os.path.join(custom_root, cv), False))
            candidate_dirs.append((custom_root, True))

        # 1. Thư mục cha suy ra trực tiếp từ địa chỉ `DuongDanAnh` của học viên trong CSDL
        if sample_db_paths:
            seen_parents = set()
            for sp in sample_db_paths[:25]:
                if not sp or is_http_address(sp):
                    continue
                for mapped in self._map_address_candidates(sp, is_source=is_source):
                    parent_d = os.path.dirname(mapped)
                    if parent_d and parent_d.lower() not in seen_parents:
                        seen_parents.add(parent_d.lower())
                        candidate_dirs.append((parent_d, False))

        # 2. Các thư mục lưu ảnh khóa học tiêu chuẩn trên ổ D:\ máy chủ
        for root in roots:
            for cv in course_variants:
                candidate_dirs.extend(
                    [
                        (os.path.join(root, "GPLX_DATA", "GPLX_ANH", "CSDT", "ANH_CM", cv), False),
                        (os.path.join(root, "GPLX_DATA", "CHÍNH", cv), False),
                        (os.path.join(root, "GPLX", "CSDT", cv), False),
                        (os.path.join(root, "GPLX_DATA", cv), False),
                        (os.path.join(root, "IMAGE_GPLX", "79106", cv), False),
                        (os.path.join(root, "IMAGE_GPLX", "79162", cv), False),
                        (os.path.join(root, "IMAGE_GPLX", cv), False),
                        (os.path.join(root, "FPT V5", "MOTO", "IMAGE_GPLX", cv), False),
                        (os.path.join(root, "FPT V5", "OTO", "IMAGE_GPLX", cv), False),
                        (os.path.join(root, "FPT V5", "MOTO", "Capture Images", cv), False),
                        (os.path.join(root, "FPT V5", "OTO", "Capture Images", cv), False),
                    ]
                )
            # Thư mục chung D:\GPLX_DATA\CHÍNH lưu file dạng {MaKhoaHoc}_{MaDK}.jp2
            candidate_dirs.append((os.path.join(root, "GPLX_DATA", "CHÍNH"), True))

        index: Dict[str, str] = {}
        visited_dirs: set = set()
        valid_exts = (".jp2", ".jpg", ".jpeg", ".png", ".bmp", ".j2k")
        cv_lowers = [c.lower() for c in course_variants]

        for d_path, is_flat_shared in candidate_dirs:
            norm_d = os.path.normpath(d_path)
            if norm_d.lower() in visited_dirs:
                continue
            visited_dirs.add(norm_d.lower())

            if not os.path.isdir(norm_d):
                continue

            try:
                with os.scandir(norm_d) as it:
                    for entry in it:
                        if not entry.is_file():
                            continue
                        fname = entry.name
                        low_name = fname.lower()
                        if not low_name.endswith(valid_exts):
                            continue

                        if is_flat_shared and cv_lowers:
                            if not any(low_name.startswith(cv_l + "_") or (cv_l in low_name) for cv_l in cv_lowers):
                                continue

                        full_p = entry.path
                        stem = os.path.splitext(low_name)[0]

                        index.setdefault(low_name, full_p)
                        index.setdefault(stem, full_p)

                        # Hoán đổi tiền tố 79162 <-> 79106 để liên kết nhanh giữa PM Mới và PM Cũ
                        index.setdefault(re.sub(r"^79162", "79106", stem), full_p)
                        index.setdefault(re.sub(r"^79106", "79162", stem), full_p)

                        # Hỗ trợ file dạng {MaKhoaHoc}_{MaDK}.jp2
                        if "_" in stem:
                            after_u = stem.split("_", 1)[1]
                            if after_u:
                                index.setdefault(after_u, full_p)
                                index.setdefault(re.sub(r"^79162", "79106", after_u), full_p)
                                index.setdefault(re.sub(r"^79106", "79162", after_u), full_p)
            except Exception:
                continue

        return index

    def resolve_student_image_address(
        self,
        raw_db_path: str,
        course_id: str = "",
        madk: str = "",
        alt_madk: str = "",
        cccd: str = "",
        disk_index: Optional[Dict[str, str]] = None,
        is_source: bool = True,
    ) -> Tuple[str, bool]:
        """
        Kết nối / phân giải địa chỉ ảnh của học viên từ `DuongDanAnh` trong CSDL sang địa chỉ thực tế.
        Trả về `(resolved_address, is_accessible)`.
        """
        raw_p = (raw_db_path or "").strip()
        if is_http_address(raw_p):
            return raw_p, True

        m = (madk or "").strip()
        am = (alt_madk or "").strip()
        c = (cccd or "").strip()
        cid = (course_id or "").strip()

        # 1. Nếu có địa chỉ cụ thể trong DB, ưu tiên kiểm tra đúng tên file trong disk_index trước
        if disk_index:
            lookup_keys: List[str] = []
            if raw_p:
                base_name = os.path.basename(raw_p.replace("/", "\\")).lower()
                base_stem = os.path.splitext(base_name)[0]
                lookup_keys.extend(
                    [
                        base_name,
                        base_stem,
                        re.sub(r"^79162", "79106", base_stem),
                        re.sub(r"^79106", "79162", base_stem),
                    ]
                )
            for mk in (m, am):
                if not mk:
                    continue
                mk_l = mk.lower()
                lookup_keys.extend(
                    [
                        mk_l,
                        re.sub(r"^79162", "79106", mk_l),
                        re.sub(r"^79106", "79162", mk_l),
                    ]
                )
                if cid:
                    lookup_keys.append(f"{cid.lower()}_{mk_l}")
            if c:
                c_l = c.lower()
                lookup_keys.extend([c_l, c_l.lstrip("0")])

            for k in lookup_keys:
                if k and k in disk_index:
                    return disk_index[k], True

        # 2. Kiểm tra trực tiếp danh sách địa chỉ ánh xạ từ `DuongDanAnh`
        if raw_p:
            mapped_cands = self._map_address_candidates(raw_p, is_source=is_source)
            for cand in mapped_cands:
                if os.path.isfile(cand):
                    return cand, True
            # Trả về địa chỉ ánh xạ trên ổ đĩa máy chủ để hiển thị rõ nơi phần mềm đang tìm
            preferred = mapped_cands[1] if len(mapped_cands) > 1 else mapped_cands[0]
            return preferred, False

        # 3. Nếu DB để trống `DuongDanAnh`, tạo địa chỉ chuẩn trên ổ D:\ theo Mã Khóa & Mã ĐK
        roots = self._get_server_drive_roots()
        base_root = (self.custom_src_img_dir if is_source else self.custom_dest_img_dir) or (
            os.path.join(roots[0], "GPLX_DATA", "GPLX_ANH", "CSDT", "ANH_CM") if roots else "D:\\"
        )
        target_m = m or am or c or "unknown"
        if cid:
            fallback_p = os.path.join(base_root, cid, f"{target_m}.jp2")
            if os.path.isfile(fallback_p):
                return fallback_p, True
            return fallback_p, False
        return "", False

    def get_default_dest_image_path(
        self,
        new_course: str,
        new_madk: str,
        src_resolved_path: str = "",
        old_course: str = "",
    ) -> str:
        """
        Xác định địa chỉ lưu file ảnh vật lý trên ổ đĩa máy hiện hành (hoặc ổ mạng đã kết nối):
        Mặc định `D:\\GPLX_DATA\\GPLX_ANH\\CSDT\\ANH_CM\\{new_course}\\{new_madk}{ext}`.
        """
        ext = ".jp2"
        if src_resolved_path and not is_http_address(src_resolved_path):
            src_ext = os.path.splitext(src_resolved_path)[1].lower()
            if src_ext in (".jp2", ".jpg", ".jpeg", ".png", ".bmp"):
                ext = src_ext

        if self.custom_dest_img_dir:
            return os.path.join(self.custom_dest_img_dir, new_course, f"{new_madk}{ext}")

        roots = self._get_server_drive_roots()
        default_root = roots[0] if roots else "D:\\"
        anh_cm_dir = os.path.join(default_root, "GPLX_DATA", "GPLX_ANH", "CSDT", "ANH_CM")
        if os.path.isdir(anh_cm_dir) or not src_resolved_path or is_http_address(src_resolved_path):
            return os.path.join(anh_cm_dir, new_course, f"{new_madk}{ext}")

        if old_course and old_course in src_resolved_path:
            parent_dest = os.path.dirname(src_resolved_path).replace(old_course, new_course).replace("79162", "79106")
            return os.path.join(parent_dest, f"{new_madk}{ext}")

        return os.path.join(anh_cm_dir, new_course, f"{new_madk}{ext}")

    def get_default_dest_db_image_path(
        self,
        new_course: str,
        new_madk: str,
        raw_ref_path: str = "",
        src_resolved_path: str = "",
        default_unc_root: str = "\\\\Dp-server\\d",
    ) -> str:
        """
        Xác định chuỗi `DuongDanAnh` chuẩn lưu vào CSDL `gplx_csdt` (PM Cũ):
        - Luôn đặt đúng thư mục `{new_course}` và tên file `{new_madk}{ext}`.
        - Giữ chuẩn UNC mạng nội bộ (VD: `\\\\Dp-server\\d\\GPLX_DATA\\GPLX_ANH\\CSDT\\ANH_CM\\{new_course}\\{new_madk}.jp2`)
          để mọi máy trạm trong LAN và máy chủ đều đọc được ảnh.
        """
        ext = ".jp2"
        for candidate_p in (src_resolved_path, raw_ref_path):
            if candidate_p and not is_http_address(candidate_p):
                cand_ext = os.path.splitext(candidate_p)[1].lower()
                if cand_ext in (".jp2", ".jpg", ".jpeg", ".png", ".bmp"):
                    ext = cand_ext
                    break

        if self.custom_dest_img_dir:
            return os.path.join(self.custom_dest_img_dir, new_course, f"{new_madk}{ext}")

        ref_win = (raw_ref_path or "").strip().replace("/", "\\")
        if ref_win.startswith("\\\\"):
            unc_parts = ref_win.lstrip("\\").split("\\", 2)
            if len(unc_parts) >= 2:
                unc_root = f"\\\\{unc_parts[0]}\\{unc_parts[1]}"
                return f"{unc_root}\\GPLX_DATA\\GPLX_ANH\\CSDT\\ANH_CM\\{new_course}\\{new_madk}{ext}"

        if default_unc_root:
            clean_unc = default_unc_root.rstrip("\\")
            return f"{clean_unc}\\GPLX_DATA\\GPLX_ANH\\CSDT\\ANH_CM\\{new_course}\\{new_madk}{ext}"

        return self.get_default_dest_image_path(
            new_course=new_course,
            new_madk=new_madk,
            src_resolved_path=src_resolved_path,
        )

    # ------------------------------------------------------------------
    # LẤY DANH SÁCH KHÓA HỌC ĐANG CÓ TRÊN PM MỚI VÀ PM CŨ
    # ------------------------------------------------------------------
    @staticmethod
    def _is_course_matching_mode(cid: str, cname: str, hang: str, mode: str) -> bool:
        """
        Phân loại khóa học bên PM Cũ (gplx_csdt dùng chung 1 DB cho cả Ô tô và Mô tô):
        - Hệ Mô tô (mode == 'moto'): Hạng bắt đầu bằng 'A' (A1, A2, A3, A4, A, A11, A1m...)
          hoặc Mã khóa / Tên khóa có dấu hiệu Mô tô (VD: 79106K26A048, K25A..., A1, A2, MÔ TÔ).
        - Hệ Ô tô (mode == 'oto'): Hạng bắt đầu bằng B, C, D, E, F (B1, B11, B2, B, C, C1, D, E, FC...)
          hoặc các khóa không phải hạng A.
        """
        h_up = (hang or "").strip().upper()
        c_up = (cid or "").strip().upper()
        n_up = (cname or "").strip().upper()
        combined = f"{c_up} {n_up}"

        is_moto: Optional[bool] = None
        if h_up:
            if h_up.startswith("A"):
                is_moto = True
            elif h_up.startswith(("B", "C", "D", "E", "F")):
                is_moto = False

        if is_moto is None:
            if re.search(r"(K\d{2}A\d+|HẠNG\s*A|HANG\s*A|\bA[1234M]\b|MOTO|MÔ\s*TÔ|MO\s*TO)", combined):
                is_moto = True
            elif re.search(r"(K\d{2}[BCDEF]\d+|\bB[12]?\b|\bC1?\b|OTO|Ô\s*TÔ|O\s*TO)", combined):
                is_moto = False
            else:
                # Nếu khóa chưa có học viên và không rõ chữ cái, mặc định hiển thị ở cả 2 để không bị sót khóa mới tạo
                return True

        return is_moto if mode == "moto" else (not is_moto)

    def list_available_courses(self, is_source: bool, mode: str = "oto") -> List[Dict[str, Any]]:
        """
        Truy vấn danh sách khóa học trên PM Mới hoặc PM Cũ, kèm số lượng học viên đã có địa chỉ ảnh (`DuongDanAnh`).
        Tự động lọc đúng khóa Mô tô / Ô tô trên CSDL đích (gplx_csdt).
        """
        db_name = (
            (self.db_config["db_oto"] if mode == "oto" else self.db_config["db_moto"])
            if is_source
            else self.db_config["db_dest"]
        )
        conn = None
        try:
            conn = self._open_conn(db_name)
            rows: List[Dict[str, Any]] = []

            kh_cols: List[str] = []
            try:
                col_dicts = conn.query_dicts(
                    "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'KhoaHoc'"
                )
                kh_cols = [str(c.get("COLUMN_NAME") or "") for c in col_dicts]
            except Exception:
                kh_cols = []

            kh_cols_upper = {c.upper(): c for c in kh_cols}
            ma_col = kh_cols_upper.get("MAKHOAHOC") or kh_cols_upper.get("MAKH")
            if ma_col:
                ten_col = kh_cols_upper.get("TENKHOAHOC") or kh_cols_upper.get("TENKH")
                hang_col = (
                    kh_cols_upper.get("HANGGPLX")
                    or kh_cols_upper.get("HANGDT")
                    or kh_cols_upper.get("HANGDAOTAO")
                )
                ngay_col = (
                    kh_cols_upper.get("NGAYKG")
                    or kh_cols_upper.get("NGAYKHAIGIANG")
                    or kh_cols_upper.get("NGAYBD")
                )

                ten_expr = f"ISNULL(k.[{ten_col}], '')" if ten_col else "''"
                hang_expr = (
                    f"COALESCE(NULLIF(LTRIM(RTRIM(h.hang)), ''), NULLIF(LTRIM(RTRIM(k.[{hang_col}])), ''), '')"
                    if hang_col
                    else "ISNULL(h.hang, '')"
                )
                ngay_expr = f"k.[{ngay_col}]" if ngay_col else "NULL"
                order_ngay = f"k.[{ngay_col}] DESC, " if ngay_col else ""

                try:
                    rows = conn.query_dicts(
                        f"""
                        SELECT
                            COALESCE(k.[{ma_col}], h.MaKhoaHoc) AS course_id,
                            {ten_expr} AS course_name,
                            {hang_expr} AS hang,
                            ISNULL(h.student_count, 0) AS student_count,
                            ISNULL(h.addr_count, 0) AS addr_count,
                            {ngay_expr} AS start_date
                        FROM KhoaHoc k
                        FULL OUTER JOIN (
                            SELECT
                                MaKhoaHoc,
                                COUNT(*) AS student_count,
                                SUM(CASE WHEN DuongDanAnh IS NOT NULL AND LTRIM(RTRIM(DuongDanAnh)) <> '' THEN 1 ELSE 0 END) AS addr_count,
                                MAX(NULLIF(LTRIM(RTRIM(HangDaoTao)), '')) AS hang
                            FROM NguoiLX_HoSo
                            WHERE MaKhoaHoc IS NOT NULL AND LTRIM(RTRIM(MaKhoaHoc)) <> ''
                            GROUP BY MaKhoaHoc
                        ) h ON LTRIM(RTRIM(k.[{ma_col}])) = LTRIM(RTRIM(h.MaKhoaHoc))
                        WHERE COALESCE(k.[{ma_col}], h.MaKhoaHoc) IS NOT NULL
                          AND LTRIM(RTRIM(COALESCE(k.[{ma_col}], h.MaKhoaHoc))) <> ''
                        ORDER BY
                            {order_ngay}
                            LEN(LTRIM(RTRIM(COALESCE(k.[{ma_col}], h.MaKhoaHoc)))) DESC,
                            LTRIM(RTRIM(COALESCE(k.[{ma_col}], h.MaKhoaHoc))) DESC
                        """
                    )
                except Exception:
                    rows = []

            if not rows:
                rows = conn.query_dicts(
                    """
                    SELECT
                        MaKhoaHoc AS course_id,
                        '' AS course_name,
                        MAX(HangDaoTao) AS hang,
                        COUNT(*) AS student_count,
                        SUM(CASE WHEN DuongDanAnh IS NOT NULL AND LTRIM(RTRIM(DuongDanAnh)) <> '' THEN 1 ELSE 0 END) AS addr_count,
                        NULL AS start_date
                    FROM NguoiLX_HoSo
                    WHERE MaKhoaHoc IS NOT NULL AND LTRIM(RTRIM(MaKhoaHoc)) <> ''
                    GROUP BY MaKhoaHoc
                    ORDER BY MaKhoaHoc DESC
                    """
                )

            history = self.load_migration_history()
            src_migrated_map = {h.get("old_course", ""): h for h in history if h.get("old_course")}
            dest_migrated_map = {h.get("new_course", ""): h for h in history if h.get("new_course")}

            result: List[Dict[str, Any]] = []
            for r in rows:
                cid = str(r.get("course_id") or "").strip()
                if not cid:
                    continue
                cname = str(r.get("course_name") or "").strip()
                hang_val = str(r.get("hang") or "").strip()

                # Khi truy vấn bên PM Cũ (gplx_csdt chứa chung cả Ô tô và Mô tô), lọc đúng theo hệ đang chọn!
                if not is_source and not self._is_course_matching_mode(cid, cname, hang_val, mode):
                    continue

                s_date = r.get("start_date")
                if isinstance(s_date, (datetime.date, datetime.datetime)):
                    date_str = s_date.strftime("%d/%m/%Y")
                else:
                    date_str = str(s_date or "").strip()[:10]

                if is_source and cid in src_migrated_map:
                    paired_c = str(src_migrated_map[cid].get("new_course") or "").strip()
                    mig_info = f"✅ Đã chuyển ➔ {paired_c}"
                    is_migrated = True
                elif (not is_source) and cid in dest_migrated_map:
                    paired_c = str(dest_migrated_map[cid].get("old_course") or "").strip()
                    mig_info = f"✅ Đã nhận ⬅ {paired_c}"
                    is_migrated = True
                else:
                    paired_c = ""
                    mig_info = "-"
                    is_migrated = False

                st_cnt = int(r.get("student_count") or 0)
                addr_cnt = int(r.get("addr_count") or 0)
                result.append(
                    {
                        "course_id": cid,
                        "course_name": cname,
                        "hang": hang_val,
                        "student_count": st_cnt,
                        "addr_count": addr_cnt,
                        "start_date": date_str,
                        "migrated_info": mig_info,
                        "is_migrated": is_migrated,
                        "paired_course": paired_c,
                    }
                )
            return result
        finally:
            if conn:
                conn.close()

    def list_both_courses(self, mode: str = "oto") -> Dict[str, Any]:
        """Lấy đồng thời danh sách khóa học trên PM Mới & PM Cũ và kiểm tra ổ đĩa ảnh."""
        src_list: List[Dict[str, Any]] = []
        dest_list: List[Dict[str, Any]] = []
        errors: List[str] = []

        try:
            src_list = self.list_available_courses(is_source=True, mode=mode)
        except Exception as e:
            errors.append(f"Lỗi tải DS khóa PM Mới: {e}")

        try:
            dest_list = self.list_available_courses(is_source=False, mode=mode)
        except Exception as e:
            errors.append(f"Lỗi tải DS khóa PM Cũ: {e}")

        drv_ok, drv_msg = self.check_image_drive_status()

        return {
            "source_courses": src_list,
            "dest_courses": dest_list,
            "drive_ok": drv_ok,
            "drive_msg": drv_msg,
            "errors": errors,
        }

    # ------------------------------------------------------------------
    # XEM DANH SÁCH HỌC VIÊN & ĐỐI CHIẾU TRỰC TIẾP QUA ĐỊA CHỈ ẢNH
    # ------------------------------------------------------------------
    @staticmethod
    def _format_any_date(val: Any, with_time: bool = False) -> str:
        if val is None:
            return ""
        if isinstance(val, datetime.datetime):
            return val.strftime("%d/%m/%Y %H:%M:%S" if with_time else "%d/%m/%Y")
        if isinstance(val, datetime.date):
            return val.strftime("%d/%m/%Y")
        s = str(val).strip()
        if not s:
            return ""
        if len(s) == 8 and s.isdigit():
            return f"{s[6:8]}/{s[4:6]}/{s[0:4]}"
        if len(s) >= 10 and s[4] in ("-", "/") and s[7] in ("-", "/"):
            return f"{s[8:10]}/{s[5:7]}/{s[0:4]}" + (s[10:19] if with_time and len(s) >= 19 else "")
        return s

    @staticmethod
    def _format_gender(val: Any) -> str:
        if val is None:
            return ""
        s = str(val).strip().upper()
        if s in ("M", "1", "TRUE", "NAM"):
            return "Nam"
        if s in ("F", "0", "FALSE", "NU", "NỮ"):
            return "Nữ"
        return str(val).strip()

    @staticmethod
    def _format_tt_xuly(val: Any) -> str:
        code = str(val or "").strip()
        if not code:
            return ""
        tt_names = {
            "01": "01 - Mới tiếp nhận",
            "02": "02 - Chờ duyệt",
            "03": "03 - Đã nhận ảnh",
            "05": "05 - Đã lập BC1",
            "06": "06 - Không duyệt BC1",
            "07": "07 - Đã duyệt BC1",
            "09": "09 - Đạt tốt nghiệp",
            "10": "10 - Không đạt TN",
            "11": "11 - Đã lập BC2",
            "12": "12 - Đã gửi BC2",
            "13": "13 - Đã duyệt BC2",
            "14": "14 - Từ chối BC2",
            "16": "16 - Đạt sát hạch",
            "17": "17 - Chưa đạt SH",
        }
        return tt_names.get(code, code)

    @classmethod
    def _format_student_detail_dict(cls, row: Optional[Dict[str, Any]], fallback_course: str = "") -> Dict[str, str]:
        if not row:
            return {}
        hang_gplx = str(row.get("HangGPLX") or "").strip()
        hang_dt = str(row.get("HangDaoTao") or row.get("hang") or "").strip()
        if hang_gplx and hang_dt and hang_gplx.upper() != hang_dt.upper():
            hang_display = f"{hang_gplx} ({hang_dt})"
        else:
            hang_display = hang_dt or hang_gplx

        kl = row.get("KetLuanCSDT")
        if kl is True or str(kl).strip() == "1":
            kl_str = "Đạt"
        elif kl is False or str(kl).strip() == "0":
            kl_str = "Không đạt"
        else:
            kl_str = ""

        tg_bd = cls._format_any_date(row.get("TGBatDau"))
        tg_kt = cls._format_any_date(row.get("TGKetThuc"))
        tg_dt_str = f"{tg_bd} ➔ {tg_kt}" if (tg_bd or tg_kt) else ""

        return {
            "HoVaTen": str(row.get("HoVaTen") or "").strip(),
            "cccd": str(row.get("SoCMT") or row.get("cccd") or "").strip(),
            "NgayCapCMT": cls._format_any_date(row.get("NgayCapCMT")),
            "NoiCapCMT": str(row.get("NoiCapCMT") or "").strip(),
            "dob": cls._format_any_date(row.get("NgaySinh") or row.get("dob")),
            "GioiTinh": cls._format_gender(row.get("GioiTinh")),
            "NoiTT": str(row.get("NoiTT") or row.get("NoiCT") or "").strip(),
            "MaDK": str(row.get("MaDK") or "").strip(),
            "SoHoSo": str(row.get("SoHoSo") or "").strip(),
            "MaKhoaHoc": str(row.get("MaKhoaHoc") or fallback_course or "").strip(),
            "HangGPLX": hang_gplx,
            "HangDaoTao": hang_dt,
            "hang_display": hang_display,
            "TT_XuLy": str(row.get("TT_XuLy") or "").strip(),
            "TT_XuLy_Label": cls._format_tt_xuly(row.get("TT_XuLy")),
            "KetLuanCSDT": kl_str,
            "SoGiayCNTN": str(row.get("SoGiayCNTN") or "").strip(),
            "SoQuyetDinhTN": str(row.get("SoQuyetDinhTN") or "").strip(),
            "NgayRaQDTN": cls._format_any_date(row.get("NgayRaQDTN")),
            "SoSoTN": str(row.get("SoSoTN") or "").strip(),
            "NgayVaoSoTN": cls._format_any_date(row.get("NgayVaoSoTN")),
            "TGBatDau": tg_bd,
            "TGKetThuc": tg_kt,
            "TG_DaoTao": tg_dt_str,
            "NgaySua": cls._format_any_date(row.get("NgaySua"), with_time=True),
            "DuongDanAnh_DB": str(row.get("DuongDanAnh") or "").strip(),
        }

    def get_course_preview(self, course_id: str, is_source: bool, mode: str = "moto") -> List[Dict[str, Any]]:
        course_id = course_id.strip()
        if not course_id:
            return []
        db_name = (
            (self.db_config["db_oto"] if mode == "oto" else self.db_config["db_moto"])
            if is_source
            else self.db_config["db_dest"]
        )
        conn = None
        try:
            conn = self._open_conn(db_name)
            rows = conn.query_dicts(
                """
                SELECT n.*, h.*,
                       n.SoCMT AS cccd, n.NgaySinh AS dob, h.HangDaoTao AS hang
                FROM NguoiLX n
                JOIN NguoiLX_HoSo h ON n.MaDK = h.MaDK
                WHERE h.MaKhoaHoc = ?
                ORDER BY h.SoHoSo ASC, h.MaDK ASC
                """,
                (course_id,),
            )

            sample_paths = [str(r.get("DuongDanAnh") or "").strip() for r in rows if r.get("DuongDanAnh")]
            disk_index = self._build_course_disk_index(
                course_id, sample_db_paths=sample_paths, is_source=is_source
            )

            for r in rows:
                raw_p = str(r.get("DuongDanAnh") or "").strip()
                madk_val = str(r.get("MaDK") or "").strip()
                cccd_val = str(r.get("cccd") or "").strip()

                resolved_p, f_exists = self.resolve_student_image_address(
                    raw_db_path=raw_p,
                    course_id=course_id,
                    madk=madk_val,
                    cccd=cccd_val,
                    disk_index=disk_index,
                    is_source=is_source,
                )
                r["raw_db_path"] = raw_p
                r["DuongDanAnh"] = resolved_p or raw_p
                r["file_exists"] = f_exists
                r["formatted_info"] = self._format_student_detail_dict(r, course_id)
                if f_exists and resolved_p and not is_http_address(resolved_p):
                    try:
                        r["file_size_kb"] = round(os.path.getsize(resolved_p) / 1024, 1)
                    except Exception:
                        r["file_size_kb"] = 0.0
                else:
                    r["file_size_kb"] = 0.0
            return rows
        finally:
            if conn:
                conn.close()

    def compare_course_images(
        self,
        old_course: str,
        new_course: str,
        mode: str = "oto",
    ) -> Dict[str, Any]:
        """
        Đối chiếu toàn diện danh sách học viên & kết nối trực tiếp tới địa chỉ ảnh của từng học viên
        giữa Khóa Nguồn (PM Mới) và Khóa Đích (PM Cũ - gplx_csdt).
        """
        old_course = old_course.strip()
        new_course = new_course.strip()
        if not old_course or not new_course:
            raise ValueError("Vui lòng nhập đầy đủ cả Mã Khóa Nguồn (PM Mới) và Mã Khóa Đích (PM Cũ).")

        src_db = self.db_config["db_oto"] if mode == "oto" else self.db_config["db_moto"]
        dest_db = self.db_config["db_dest"]

        conn_src = None
        conn_dest = None
        try:
            conn_src = self._open_conn(src_db)
            conn_dest = self._open_conn(dest_db)

            src_rows = conn_src.query_dicts(
                """
                SELECT n.*, h.*,
                       n.SoCMT AS cccd, n.NgaySinh AS dob, h.HangDaoTao AS hang
                FROM NguoiLX n
                JOIN NguoiLX_HoSo h ON n.MaDK = h.MaDK
                WHERE h.MaKhoaHoc = ?
                ORDER BY h.SoHoSo ASC, h.MaDK ASC
                """,
                (old_course,),
            )
            dest_rows = conn_dest.query_dicts(
                """
                SELECT n.*, h.*,
                       n.SoCMT AS cccd, n.NgaySinh AS dob, h.HangDaoTao AS hang
                FROM NguoiLX n
                JOIN NguoiLX_HoSo h ON n.MaDK = h.MaDK
                WHERE h.MaKhoaHoc = ?
                ORDER BY h.SoHoSo ASC, h.MaDK ASC
                """,
                (new_course,),
            )
        finally:
            if conn_src:
                conn_src.close()
            if conn_dest:
                conn_dest.close()

        src_sample_paths = [str(r.get("DuongDanAnh") or "").strip() for r in src_rows if r.get("DuongDanAnh")]
        dest_sample_paths = [str(r.get("DuongDanAnh") or "").strip() for r in dest_rows if r.get("DuongDanAnh")]
        src_disk_index = self._build_course_disk_index(
            old_course, sample_db_paths=src_sample_paths, is_source=True
        )
        dest_disk_index = self._build_course_disk_index(
            new_course, sample_db_paths=dest_sample_paths, is_source=False
        )

        # Lập chỉ mục học viên bên PM Cũ CHỈ theo CCCD chính xác (hoặc Họ tên + Ngày sinh nếu thiếu CCCD)
        # TUYỆT ĐỐI KHÔNG ghép theo 3 số cuối MaDK để tránh ghép nhầm 2 học viên khác nhau!
        dest_by_cccd: Dict[str, Dict[str, Any]] = {}
        dest_by_name_dob: Dict[Tuple[str, str], Dict[str, Any]] = {}
        dest_by_exact_madk: Dict[str, Dict[str, Any]] = {}

        def _norm_name(val: Any) -> str:
            return " ".join(str(val or "").strip().lower().split())

        def _norm_dob(val: Any) -> str:
            if isinstance(val, (datetime.date, datetime.datetime)):
                return val.strftime("%Y-%m-%d")
            return str(val or "").strip()[:10]

        for d in dest_rows:
            c = str(d.get("cccd") or "").strip()
            m = str(d.get("MaDK") or "").strip()
            nm = _norm_name(d.get("HoVaTen"))
            db_str = _norm_dob(d.get("dob"))
            if c:
                dest_by_cccd[c] = d
            if nm and db_str:
                dest_by_name_dob[(nm, db_str)] = d
            if m:
                dest_by_exact_madk[m] = d

        compared_list: List[Dict[str, Any]] = []
        stats = {
            "total": len(src_rows),
            "dest_total": len(dest_rows),
            "match": 0,
            "mismatch": 0,
            "missing_dest": 0,
            "missing_src": 0,
            "missing_both": 0,
            "not_migrated": 0,
        }

        base_rows = src_rows if src_rows else dest_rows
        using_src_as_base = bool(src_rows)

        for idx, s_row in enumerate(base_rows, 1):
            cccd = str(s_row.get("cccd") or "").strip()
            src_madk = str(s_row.get("MaDK") or "").strip() if using_src_as_base else ""
            src_name = str(s_row.get("HoVaTen") or "").strip() if using_src_as_base else ""

            if using_src_as_base:
                d_row = None
                if cccd and cccd in dest_by_cccd:
                    d_row = dest_by_cccd[cccd]
                else:
                    nm_key = (_norm_name(src_name), _norm_dob(s_row.get("dob")))
                    if nm_key[0] and nm_key in dest_by_name_dob:
                        cand_d = dest_by_name_dob[nm_key]
                        cand_cccd = str(cand_d.get("cccd") or "").strip()
                        # Chỉ chấp nhận nếu CCCD trùng hoặc 1 trong 2 bên trống CCCD
                        if not cccd or not cand_cccd or cccd == cand_cccd:
                            d_row = cand_d
                    if not d_row and src_madk:
                        mapped_madk = re.sub(r"^79162", "79106", src_madk)
                        cand_d = dest_by_exact_madk.get(src_madk) or dest_by_exact_madk.get(mapped_madk)
                        if cand_d:
                            cand_cccd = str(cand_d.get("cccd") or "").strip()
                            cand_nm = _norm_name(cand_d.get("HoVaTen"))
                            if (cccd and cccd == cand_cccd) or (cand_nm and cand_nm == _norm_name(src_name)):
                                d_row = cand_d
            else:
                d_row = s_row
                s_row = {}

            dest_madk = str(d_row.get("MaDK") or "").strip() if d_row else ""
            dest_cccd = str(d_row.get("cccd") or "").strip() if d_row else ""
            dest_name = str(d_row.get("HoVaTen") or "").strip() if d_row else ""
            raw_src_path = str(s_row.get("DuongDanAnh") or "").strip()
            raw_dest_path = str(d_row.get("DuongDanAnh") or "").strip() if d_row else ""

            # 1. Kết nối địa chỉ ảnh học viên bên PM Mới (chỉ dùng đúng thông tin của học viên bên PM Mới)
            if using_src_as_base:
                src_path, src_file_exists = self.resolve_student_image_address(
                    raw_db_path=raw_src_path,
                    course_id=old_course,
                    madk=src_madk,
                    alt_madk="",
                    cccd=cccd,
                    disk_index=src_disk_index,
                    is_source=True,
                )
            else:
                src_path, src_file_exists = "", False

            # 2. Kết nối địa chỉ ảnh học viên bên PM Cũ (CHỈ tìm ảnh khi đúng học viên đó có mặt trong khóa PM Cũ!)
            if d_row is not None:
                resolved_dest_path, dest_file_exists = self.resolve_student_image_address(
                    raw_db_path=raw_dest_path,
                    course_id=new_course,
                    madk=dest_madk,
                    alt_madk=src_madk if (cccd and cccd == dest_cccd) else "",
                    cccd=dest_cccd or cccd,
                    disk_index=dest_disk_index,
                    is_source=False,
                )
                expected_dest_path = resolved_dest_path
                if not dest_file_exists and dest_madk:
                    expected_dest_path = self.get_default_dest_image_path(
                        new_course=new_course,
                        new_madk=dest_madk,
                        src_resolved_path=src_path or raw_dest_path,
                        old_course=old_course,
                    )
                    dest_file_exists = bool(
                        expected_dest_path
                        and (is_http_address(expected_dest_path) or os.path.isfile(expected_dest_path))
                    )
            else:
                expected_dest_path = ""
                dest_file_exists = False

            src_bytes = read_student_image_bytes(src_path) if src_file_exists else None
            dest_bytes = read_student_image_bytes(expected_dest_path) if dest_file_exists else None

            src_file_exists = bool(src_bytes)
            dest_file_exists = bool(dest_bytes)

            if not d_row:
                status_code = "NOT_MIGRATED"
                status_text = "🆕 Chưa có HV ở khóa PM Cũ"
                detail_text = (
                    f"Học viên [{src_name} - CCCD: {cccd}] không có trong khóa [{new_course}] bên PM Cũ "
                    f"(Chưa chuyển dữ liệu hoặc đang chọn nhầm khóa đích)"
                )
                sim_pct = 0.0
                exact_md5 = False
                src_md5 = ""
                dest_md5 = ""
                stats["not_migrated"] += 1
            else:
                cmp_info = compare_two_image_bytes(src_bytes, dest_bytes)
                sim_pct = cmp_info["similarity_pct"]
                exact_md5 = cmp_info["exact_md5"]
                src_md5 = cmp_info["src_md5"]
                dest_md5 = cmp_info["dest_md5"]
                detail_text = cmp_info["detail_text"]
                status_code = cmp_info["status_code"]
                status_text = cmp_info["status_text"]
                if status_code == "MATCH":
                    stats["match"] += 1
                elif status_code == "MISMATCH":
                    stats["mismatch"] += 1
                elif status_code == "MISSING_DEST":
                    stats["missing_dest"] += 1
                elif status_code == "MISSING_SRC":
                    stats["missing_src"] += 1
                else:
                    stats["missing_both"] += 1

            compared_list.append(
                {
                    "stt": idx,
                    "HoVaTen": src_name or dest_name,
                    "src_HoVaTen": src_name,
                    "dest_HoVaTen": dest_name,
                    "cccd": cccd or dest_cccd,
                    "src_cccd": cccd,
                    "dest_cccd": dest_cccd,
                    "MaDK": dest_madk or src_madk,
                    "src_MaDK": src_madk,
                    "dest_MaDK": dest_madk,
                    "dob": s_row.get("dob") or (d_row or {}).get("dob"),
                    "hang": s_row.get("hang") or (d_row or {}).get("hang") or "",
                    "src_info": self._format_student_detail_dict(s_row, old_course) if s_row else {},
                    "dest_info": self._format_student_detail_dict(d_row, new_course) if d_row else {},
                    "raw_src_db_path": raw_src_path,
                    "raw_dest_db_path": raw_dest_path,
                    "DuongDanAnh": expected_dest_path or src_path,
                    "src_path": src_path,
                    "dest_path": expected_dest_path,
                    "src_file_exists": src_file_exists,
                    "dest_file_exists": dest_file_exists,
                    "src_size_kb": round(len(src_bytes) / 1024, 1) if src_bytes else 0.0,
                    "dest_size_kb": round(len(dest_bytes) / 1024, 1) if dest_bytes else 0.0,
                    "similarity_pct": sim_pct,
                    "exact_md5": exact_md5,
                    "src_md5": src_md5,
                    "dest_md5": dest_md5,
                    "status_code": status_code,
                    "status_text": status_text,
                    "detail_text": detail_text,
                }
            )

        return {"rows": compared_list, "stats": stats}

    def copy_single_image_to_dest(
        self,
        src_address: str,
        dest_path: str,
        dest_madk: str = "",
        update_db: bool = True,
    ) -> Dict[str, Any]:
        """Copy ảnh của 1 học viên từ địa chỉ ảnh PM Mới sang địa chỉ PM Cũ (và cập nhật DuongDanAnh nếu cần)."""
        src_addr = (src_address or "").strip()
        dst_p = (dest_path or "").strip()
        if not src_addr:
            return {"success": False, "message": "Học viên này chưa có địa chỉ ảnh bên PM Mới."}
        if not dst_p or is_http_address(dst_p):
            return {"success": False, "message": "Chưa xác định được đường dẫn lưu file bên PM Cũ."}

        dest_dir = os.path.dirname(dst_p)
        if dest_dir and not os.path.exists(dest_dir):
            os.makedirs(dest_dir, exist_ok=True)

        if not is_http_address(src_addr) and os.path.isfile(src_addr):
            if os.path.normpath(src_addr).lower() != os.path.normpath(dst_p).lower():
                shutil.copy2(src_addr, dst_p)
        else:
            raw = read_student_image_bytes(src_addr)
            if not raw:
                return {"success": False, "message": f"Không thể đọc ảnh từ địa chỉ nguồn:\n{src_addr}"}
            with open(dst_p, "wb") as f:
                f.write(raw)

        if update_db and dest_madk:
            conn = None
            try:
                conn = self._open_conn(self.db_config["db_dest"])
                hs_info = conn.query_dicts(
                    "SELECT MaKhoaHoc, DuongDanAnh FROM NguoiLX_HoSo WHERE MaDK = ?",
                    (dest_madk,),
                )
                if hs_info:
                    mk = str(hs_info[0].get("MaKhoaHoc") or "").strip()
                    cur_db_p = str(hs_info[0].get("DuongDanAnh") or "").strip()
                    db_p = (
                        self.get_default_dest_db_image_path(
                            new_course=mk,
                            new_madk=dest_madk,
                            raw_ref_path=cur_db_p,
                            src_resolved_path=dst_p,
                        )
                        if mk
                        else dst_p
                    )
                    conn.execute_non_query(
                        "UPDATE NguoiLX_HoSo SET DuongDanAnh = ? WHERE MaDK = ?",
                        (db_p, dest_madk),
                    )
            except Exception:
                pass
            finally:
                if conn:
                    conn.close()

        return {"success": True, "dest_path": dst_p, "size_kb": round(os.path.getsize(dst_p) / 1024, 1)}

    def sync_images_to_dest_disk(
        self,
        compared_rows: List[Dict[str, Any]],
        overwrite_mismatch: bool = False,
        update_db_paths: bool = True,
    ) -> Dict[str, Any]:
        """
        Đồng bộ hàng loạt file ảnh trực tiếp từ địa chỉ ảnh PM Mới sang địa chỉ ảnh PM Cũ trên máy chủ.
        """
        copied_count = 0
        skipped_count = 0
        fail_count = 0
        errors: List[str] = []
        db_updates: List[Tuple[str, str]] = []

        for r in compared_rows:
            status = r.get("status_code")
            if status == "MATCH":
                skipped_count += 1
                continue
            if status == "MISMATCH" and not overwrite_mismatch:
                skipped_count += 1
                continue

            dest_path = str(r.get("dest_path") or "").strip()
            src_path = str(r.get("src_path") or "").strip()
            dest_madk = str(r.get("dest_MaDK") or "").strip()

            if not dest_path or not src_path or is_http_address(dest_path):
                skipped_count += 1
                continue

            try:
                dest_dir = os.path.dirname(dest_path)
                if dest_dir and not os.path.exists(dest_dir):
                    os.makedirs(dest_dir, exist_ok=True)

                if not is_http_address(src_path) and os.path.isfile(src_path):
                    if os.path.normpath(src_path).lower() != os.path.normpath(dest_path).lower():
                        shutil.copy2(src_path, dest_path)
                    copied_count += 1
                    if dest_madk:
                        db_updates.append((dest_path, dest_madk))
                else:
                    raw = read_student_image_bytes(src_path)
                    if raw:
                        with open(dest_path, "wb") as f:
                            f.write(raw)
                        copied_count += 1
                        if dest_madk:
                            db_updates.append((dest_path, dest_madk))
                    else:
                        skipped_count += 1
            except Exception as e:
                fail_count += 1
                errors.append(f"Lỗi ghi ảnh {r.get('HoVaTen')} ({dest_path}): {e}")

        if update_db_paths and db_updates:
            conn = None
            try:
                conn = self._open_conn(self.db_config["db_dest"])
                for d_path, d_madk in db_updates:
                    try:
                        hs_info = conn.query_dicts(
                            "SELECT MaKhoaHoc, DuongDanAnh FROM NguoiLX_HoSo WHERE MaDK = ?",
                            (d_madk,),
                        )
                        mk = str(hs_info[0].get("MaKhoaHoc") or "").strip() if hs_info else ""
                        cur_db_p = str(hs_info[0].get("DuongDanAnh") or "").strip() if hs_info else ""
                        db_p = (
                            self.get_default_dest_db_image_path(
                                new_course=mk,
                                new_madk=d_madk,
                                raw_ref_path=cur_db_p,
                                src_resolved_path=d_path,
                            )
                            if mk
                            else d_path
                        )
                        conn.execute_non_query(
                            "UPDATE NguoiLX_HoSo SET DuongDanAnh = ? WHERE MaDK = ?",
                            (db_p, d_madk),
                            commit=False,
                        )
                    except Exception:
                        pass
                conn.commit()
            except Exception:
                pass
            finally:
                if conn:
                    conn.close()

        return {
            "success": True,
            "copied": copied_count,
            "skipped": skipped_count,
            "failed": fail_count,
            "errors": errors[:10],
            "message": (
                f"Đồng bộ ảnh từ địa chỉ học viên hoàn tất!\n"
                f"• Đã copy thành công sang PM Cũ: {copied_count} ảnh\n"
                f"• Bỏ qua: {skipped_count}\n"
                f"• Lỗi: {fail_count}"
            ),
        }

    # ------------------------------------------------------------------
    # CHUYỂN ĐỔI DỮ LIỆU CHÍNH & COPY ẢNH TỪ ĐỊA CHỈ HỌC VIÊN (runMigration)
    # ------------------------------------------------------------------
    @staticmethod
    def _get_non_identity_columns(conn: SqlConnectionWrapper, table_name: str) -> List[str]:
        rows = conn.query_dicts(
            f"""
            SELECT COLUMN_NAME
            FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_NAME = '{table_name}'
              AND COLUMNPROPERTY(object_id('{table_name}'), COLUMN_NAME, 'IsIdentity') = 0
            """
        )
        return [r["COLUMN_NAME"] for r in rows]

    @staticmethod
    def _process_value(
        col_name: str,
        value: Any,
        mapped_course: str,
        new_madk: str,
        new_anh_path: Optional[str],
        row: Dict[str, Any],
        dvhc_lookup: Callable[[Any, Any], Optional[str]],
    ) -> Any:
        if col_name == "MaDK":
            return new_madk
        if col_name == "MaKhoaHoc":
            return mapped_course
        if col_name == "TT_XuLy":
            return "03"
        if col_name == "DuongDanAnh" and (value or new_anh_path):
            return new_anh_path
        if col_name == "SoGiayCNTN" and isinstance(value, str):
            return value[:20]

        if col_name == "MaCSDT" and value == "79162":
            return "79106"
        if col_name == "MaDVNhanHSo" and value == "79162":
            return "79106"
        if col_name == "DonViNhanHSo":
            if not value or value == "79162":
                return "79106"

        if col_name == "NoiCT_MaDVQL":
            return dvhc_lookup(row.get("NoiCT_MaDVHC"), row.get("NoiCT_MaDVQL"))
        if col_name == "NoiCT_MaDVHC":
            resolved = dvhc_lookup(row.get("NoiCT_MaDVHC"), row.get("NoiCT_MaDVQL"))
            return row.get("NoiCT_MaDVHC") if resolved is not None else None
        if col_name == "NoiTT_MaDVQL":
            return dvhc_lookup(row.get("NoiTT_MaDVHC"), row.get("NoiTT_MaDVQL"))
        if col_name == "NoiTT_MaDVHC":
            resolved = dvhc_lookup(row.get("NoiTT_MaDVHC"), row.get("NoiTT_MaDVQL"))
            return row.get("NoiTT_MaDVHC") if resolved is not None else None

        return value

    def _insert_row(
        self,
        conn: SqlConnectionWrapper,
        table_name: str,
        columns: List[str],
        data_row: Dict[str, Any],
        mapped_course: str,
        new_madk: str,
        new_anh_path: Optional[str],
        dvhc_lookup: Callable[[Any, Any], Optional[str]],
    ):
        row_copy = dict(data_row)
        if "DonViNhanHSo" in columns and row_copy.get("DonViNhanHSo") is None:
            row_copy["DonViNhanHSo"] = "79106"

        fields: List[str] = []
        placeholders: List[str] = []
        values: List[Any] = []

        for col in columns:
            val = self._process_value(
                col, row_copy.get(col), mapped_course, new_madk, new_anh_path, row_copy, dvhc_lookup
            )
            if val is not None:
                fields.append(f"[{col}]")
                placeholders.append("?")
                values.append(val)

        sql_text = f"INSERT INTO [{table_name}] ({', '.join(fields)}) VALUES ({', '.join(placeholders)})"
        conn.execute_non_query(sql_text, tuple(values), commit=True)

    def run_migration(
        self,
        mappings: List[Tuple[str, str]],
        mode: str = "moto",
        log_callback: Optional[Callable[[str], None]] = None,
    ) -> Dict[str, Any]:
        course_map = {old.strip(): new.strip() for old, new in mappings if old.strip() and new.strip()}
        if not course_map:
            return {"success": False, "message": "Vui lòng nhập ít nhất 1 cặp mã khóa học để map."}

        src_db = self.db_config["db_oto"] if mode == "oto" else self.db_config["db_moto"]
        dest_db = self.db_config["db_dest"]

        conn_src = None
        conn_dest = None
        try:
            if log_callback:
                log_callback(f"Đang kết nối Nguồn [{src_db}] và Đích [{dest_db}]...")
            conn_src = self._open_conn(src_db)
            conn_dest = self._open_conn(dest_db)

            nl_cols = self._get_non_identity_columns(conn_dest, "NguoiLX")
            hs_cols = self._get_non_identity_columns(conn_dest, "NguoiLX_HoSo")

            dvhc_rows = conn_dest.query_dicts("SELECT MaDvhc, MaDVQL FROM DM_DVHC")
            valid_dvhc: Dict[str, List[str]] = {}
            for r in dvhc_rows:
                ma_dvhc = r.get("MaDvhc")
                if ma_dvhc:
                    valid_dvhc.setdefault(ma_dvhc, []).append(r.get("MaDVQL"))

            def dvhc_lookup(ma_dvhc: Any, ma_dvql: Any) -> Optional[str]:
                if not ma_dvhc:
                    return None
                candidates = valid_dvhc.get(ma_dvhc)
                if not candidates:
                    return None
                if ma_dvql in candidates:
                    return ma_dvql
                return candidates[0]

            old_courses = list(course_map.keys())
            placeholders = ", ".join(["?"] * len(old_courses))

            nl_data = conn_src.query_dicts(
                f"""
                SELECT n.* FROM NguoiLX n
                JOIN NguoiLX_HoSo h ON n.MaDK = h.MaDK
                WHERE h.MaKhoaHoc IN ({placeholders})
                """,
                tuple(old_courses),
            )
            hs_data = conn_src.query_dicts(
                f"""
                SELECT h.* FROM NguoiLX_HoSo h
                WHERE h.MaKhoaHoc IN ({placeholders})
                """,
                tuple(old_courses),
            )

            nl_by_madk = {r["MaDK"]: r for r in nl_data if r.get("MaDK")}

            # Lập chỉ mục thư mục ảnh trên ổ đĩa máy chủ cho từng khóa nguồn
            samples_by_course: Dict[str, List[str]] = {}
            for hr in hs_data:
                oc = str(hr.get("MaKhoaHoc") or "").strip()
                da = str(hr.get("DuongDanAnh") or "").strip()
                if oc and da:
                    samples_by_course.setdefault(oc, []).append(da)

            course_disk_index_map: Dict[str, Dict[str, str]] = {
                oc: self._build_course_disk_index(
                    oc, sample_db_paths=samples_by_course.get(oc, []), is_source=True
                )
                for oc in old_courses
            }

            success_count = 0
            updated_count = 0
            skipped_count = 0
            fail_count = 0
            copied_img_count = 0
            errors: List[str] = []

            per_course_records: Dict[Tuple[str, str], List[Dict[str, Any]]] = {}
            per_course_stats: Dict[Tuple[str, str], Dict[str, int]] = {}
            now_str = datetime.datetime.now().strftime("%d/%m/%Y %H:%M:%S")

            total = len(hs_data)
            if log_callback:
                log_callback(f"Tìm thấy {total} hồ sơ học viên. Đang chuyển dữ liệu & kết nối địa chỉ ảnh...")

            for idx, hs_row in enumerate(hs_data, 1):
                old_madk = hs_row.get("MaDK")
                nl_row = nl_by_madk.get(old_madk)
                if not nl_row or not old_madk:
                    continue

                new_madk = re.sub(r"^79162", "79106", str(old_madk))
                old_course = str(hs_row.get("MaKhoaHoc") or "").strip()
                new_course = course_map.get(old_course, old_course)
                pair_key = (old_course, new_course)
                per_course_records.setdefault(pair_key, [])
                p_stats = per_course_stats.setdefault(
                    pair_key,
                    {
                        "new_count": 0,
                        "updated_count": 0,
                        "copied_img_count": 0,
                        "skipped_count": 0,
                        "fail_count": 0,
                    },
                )

                cccd_val = str(nl_row.get("SoCMT") or "").strip()
                raw_anh_src = str(hs_row.get("DuongDanAnh") or "").strip()

                resolved_src_anh, src_exists = self.resolve_student_image_address(
                    raw_db_path=raw_anh_src,
                    course_id=old_course,
                    madk=str(old_madk),
                    alt_madk=str(new_madk),
                    cccd=cccd_val,
                    disk_index=course_disk_index_map.get(old_course),
                    is_source=True,
                )

                new_disk_anh_path = self.get_default_dest_image_path(
                    new_course=new_course,
                    new_madk=new_madk,
                    src_resolved_path=resolved_src_anh,
                    old_course=old_course,
                )
                new_db_anh_path = self.get_default_dest_db_image_path(
                    new_course=new_course,
                    new_madk=new_madk,
                    raw_ref_path=raw_anh_src,
                    src_resolved_path=resolved_src_anh,
                )

                if new_disk_anh_path and src_exists and resolved_src_anh:
                    try:
                        dest_folder = os.path.dirname(new_disk_anh_path)
                        if dest_folder and not os.path.exists(dest_folder):
                            os.makedirs(dest_folder, exist_ok=True)
                        if not is_http_address(resolved_src_anh) and os.path.isfile(resolved_src_anh):
                            if os.path.normpath(resolved_src_anh).lower() != os.path.normpath(new_disk_anh_path).lower():
                                shutil.copy2(resolved_src_anh, new_disk_anh_path)
                            copied_img_count += 1
                            p_stats["copied_img_count"] += 1
                        else:
                            raw_img = read_student_image_bytes(resolved_src_anh)
                            if raw_img:
                                with open(new_disk_anh_path, "wb") as img_f:
                                    img_f.write(raw_img)
                                copied_img_count += 1
                                p_stats["copied_img_count"] += 1
                    except Exception:
                        pass

                action_label = "Đã có sẵn"
                try:
                    check_nl = conn_dest.query_dicts("SELECT 1 AS ok FROM NguoiLX WHERE MaDK = ?", (new_madk,))
                    if not check_nl:
                        self._insert_row(
                            conn_dest, "NguoiLX", nl_cols, nl_row, new_course, new_madk, new_db_anh_path, dvhc_lookup
                        )

                    check_hs = conn_dest.query_dicts(
                        "SELECT MaKhoaHoc FROM NguoiLX_HoSo WHERE MaDK = ?", (new_madk,)
                    )
                    if not check_hs:
                        self._insert_row(
                            conn_dest, "NguoiLX_HoSo", hs_cols, hs_row, new_course, new_madk, new_db_anh_path, dvhc_lookup
                        )
                        success_count += 1
                        p_stats["new_count"] += 1
                        action_label = "Chuyển mới"
                    else:
                        current_course = check_hs[0].get("MaKhoaHoc")
                        if current_course != new_course:
                            if new_db_anh_path:
                                conn_dest.execute_non_query(
                                    "UPDATE NguoiLX_HoSo SET MaKhoaHoc = ?, DuongDanAnh = ?, TT_XuLy = '03' WHERE MaDK = ?",
                                    (new_course, new_db_anh_path, new_madk),
                                )
                            else:
                                conn_dest.execute_non_query(
                                    "UPDATE NguoiLX_HoSo SET MaKhoaHoc = ?, TT_XuLy = '03' WHERE MaDK = ?",
                                    (new_course, new_madk),
                                )
                            updated_count += 1
                            p_stats["updated_count"] += 1
                            action_label = "Cập nhật khóa"
                        else:
                            skipped_count += 1
                            p_stats["skipped_count"] += 1
                            action_label = "Đã có sẵn"

                    dob_val = nl_row.get("NgaySinh")
                    if isinstance(dob_val, (datetime.date, datetime.datetime)):
                        dob_str = dob_val.strftime("%d/%m/%Y")
                    else:
                        dob_str = str(dob_val or "")[:10]

                    per_course_records[pair_key].append(
                        {
                            "stt": len(per_course_records[pair_key]) + 1,
                            "HoVaTen": nl_row.get("HoVaTen") or "",
                            "cccd": cccd_val,
                            "dob": dob_str,
                            "hang": hs_row.get("HangDaoTao") or "",
                            "old_MaDK": str(old_madk),
                            "new_MaDK": str(new_madk),
                            "old_course": old_course,
                            "new_course": new_course,
                            "src_path": str(resolved_src_anh or raw_anh_src or ""),
                            "dest_path": str(new_disk_anh_path or new_db_anh_path or ""),
                            "action": action_label,
                            "migrated_at": now_str,
                        }
                    )
                except Exception as db_err:
                    fail_count += 1
                    p_stats["fail_count"] += 1
                    err_msg = f"Lỗi {new_madk}: {db_err}"
                    errors.append(err_msg)
                    if log_callback:
                        log_callback(err_msg)

                if log_callback and (idx % 20 == 0 or idx == total):
                    log_callback(
                        f"Tiến độ {idx}/{total} | Mới: {success_count}, Cập nhật: {updated_count}, Copy ảnh: {copied_img_count}, Lỗi: {fail_count}"
                    )

            for (o_course, n_course), rec_list in per_course_records.items():
                if rec_list:
                    self.save_migrated_course_snapshot(
                        old_course=o_course,
                        new_course=n_course,
                        mode=mode,
                        students_records=rec_list,
                        stats=per_course_stats.get((o_course, n_course), {}),
                    )

            msg = (
                f"Hoàn tất & Đã lưu lịch sử chuyển đổi! Tổng {total} hồ sơ.\n"
                f"• Chuyển mới: {success_count} | Cập nhật: {updated_count}\n"
                f"• Đã copy ảnh từ địa chỉ học viên: {copied_img_count}\n"
                f"• Bỏ qua: {skipped_count} | Thất bại: {fail_count}"
            )
            return {"success": True, "message": msg, "errors": errors[:15]}
        except Exception as e:
            return {"success": False, "message": str(e), "errors": []}
        finally:
            if conn_src:
                conn_src.close()
            if conn_dest:
                conn_dest.close()

    # ------------------------------------------------------------------
    # XUẤT ZIP & EXCEL KÈM ẢNH (ĐỌC TRỰC TIẾP TỪ ĐỊA CHỈ ẢNH HỌC VIÊN)
    # ------------------------------------------------------------------
    @staticmethod
    def export_images_zip(course_id: str, students: List[Dict[str, Any]], out_zip_path: str) -> int:
        added = 0
        with zipfile.ZipFile(out_zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
            for s in students:
                cccd = str(s.get("cccd") or "").strip()
                src_madk = str(s.get("src_MaDK") or s.get("MaDK") or "").strip()
                dest_madk = str(s.get("dest_MaDK") or "").strip()

                raw_bytes: Optional[bytes] = None
                chosen_path = ""
                for p in (s.get("dest_path"), s.get("src_path"), s.get("DuongDanAnh")):
                    p_str = str(p or "").strip()
                    if p_str:
                        b = read_student_image_bytes(p_str)
                        if b:
                            raw_bytes = b
                            chosen_path = p_str
                            break

                if not raw_bytes:
                    continue

                ext = os.path.splitext(chosen_path)[1].lower() if not is_http_address(chosen_path) else ".jp2"
                if ext not in (".jp2", ".jpg", ".jpeg", ".png", ".bmp"):
                    ext = ".jp2"
                rel_path = f"{course_id}/{dest_madk or src_madk or cccd}{ext}"
                zf.writestr(rel_path, raw_bytes)
                added += 1
        return added

    @staticmethod
    def export_excel_with_images(
        course_id: str,
        students: List[Dict[str, Any]],
        out_xlsx_path: str,
    ):
        import openpyxl  # type: ignore
        from openpyxl.drawing.image import Image as XlImage  # type: ignore
        from openpyxl.styles import Alignment, Font  # type: ignore
        from PIL import Image as PilImage  # type: ignore

        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Danh sách học viên"

        headers = [
            "STT",
            "Ảnh",
            "Họ và tên",
            "Số CCCD",
            "Mã Đăng Ký",
            "Ngày sinh",
            "Hạng",
            "Trạng thái Ảnh",
            "Địa chỉ ảnh",
        ]
        ws.append(headers)
        for col_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=1, column=col_idx)
            cell.font = Font(bold=True)
            cell.alignment = Alignment(horizontal="center", vertical="center")

        col_widths = [6, 12, 28, 18, 22, 15, 10, 24, 48]
        for i, w in enumerate(col_widths, 1):
            ws.column_dimensions[openpyxl.utils.get_column_letter(i)].width = w

        sorted_students = sorted(students, key=lambda x: str(x.get("MaDK") or ""))
        for idx, s in enumerate(sorted_students, 1):
            row_num = idx + 1
            dob_val = s.get("dob")
            if isinstance(dob_val, (datetime.date, datetime.datetime)):
                dob_str = dob_val.strftime("%d/%m/%Y")
            else:
                dob_str = str(dob_val or "")

            img_addr = str(s.get("dest_path") or s.get("src_path") or s.get("DuongDanAnh") or "")
            ws.append(
                [
                    idx,
                    "",
                    s.get("HoVaTen") or "",
                    s.get("cccd") or "",
                    s.get("MaDK") or "",
                    dob_str,
                    s.get("hang") or "",
                    s.get("status_text") or ("Có ảnh" if s.get("file_exists") else "Thiếu ảnh"),
                    img_addr,
                ]
            )
            ws.row_dimensions[row_num].height = 52

            raw_bytes: Optional[bytes] = None
            for p in (s.get("dest_path"), s.get("src_path"), s.get("DuongDanAnh")):
                p_str = str(p or "").strip()
                if p_str:
                    b = read_student_image_bytes(p_str)
                    if b:
                        raw_bytes = b
                        break

            if raw_bytes:
                try:
                    pil_img = PilImage.open(io.BytesIO(raw_bytes)).convert("RGB")
                    jpg_buf = io.BytesIO()
                    pil_img.save(jpg_buf, format="JPEG", quality=85)
                    jpg_buf.seek(0)
                    xl_img = XlImage(jpg_buf)
                    xl_img.width = 45
                    xl_img.height = 60
                    ws.add_image(xl_img, f"B{row_num}")
                except Exception:
                    pass

        wb.save(out_xlsx_path)

    # ------------------------------------------------------------------
    # 3 CÔNG CỤ TIỆN ÍCH BỔ SUNG TRÊN CSDL ĐÍCH (gplx_csdt)
    # ------------------------------------------------------------------
    def change_madk(self, course_id: str) -> Dict[str, Any]:
        course_id = course_id.strip()
        if not course_id:
            return {"success": False, "message": "Vui lòng chọn mã khóa học."}

        conn = None
        try:
            conn = self._open_conn(self.db_config["db_dest"])
            students = conn.query_dicts(
                """
                SELECT h.MaKhoaHoc, h.MaDK, h.DuongDanAnh, n.SoCMT
                FROM NguoiLX_HoSo h
                JOIN NguoiLX n ON h.MaDK = n.MaDK
                WHERE h.MaKhoaHoc = ?
                """,
                (course_id,),
            )

            # Xác định gốc UNC chuẩn đang dùng trên gplx_csdt (VD: \\Dp-server\d)
            unc_root = "\\\\Dp-server\\d"
            try:
                unc_sample = conn.query_dicts(
                    "SELECT TOP 1 DuongDanAnh FROM NguoiLX_HoSo WHERE DuongDanAnh LIKE '\\\\%'"
                )
                if unc_sample:
                    sample_p = str(unc_sample[0].get("DuongDanAnh") or "").strip().replace("/", "\\")
                    parts = sample_p.lstrip("\\").split("\\", 2)
                    if len(parts) >= 2:
                        unc_root = f"\\\\{parts[0]}\\{parts[1]}"
            except Exception:
                pass

            col_rows = conn.query_dicts(
                """
                SELECT COLUMN_NAME
                FROM INFORMATION_SCHEMA.COLUMNS
                WHERE TABLE_NAME = 'NguoiLX' AND COLUMN_NAME != 'MaDK'
                """
            )
            cols_str = ", ".join([f"[{r['COLUMN_NAME']}]" for r in col_rows])

            sample_paths = [str(s.get("DuongDanAnh") or "").strip() for s in students if s.get("DuongDanAnh")]
            dest_disk_index = self._build_course_disk_index(
                course_id, sample_db_paths=sample_paths, is_source=False
            )

            success_count = 0
            renamed_img_count = 0
            fail_count = 0
            errors: List[str] = []

            for st in students:
                old_madk = str(st.get("MaDK") or "").strip()
                ma_khoa = str(st.get("MaKhoaHoc") or course_id).strip()
                cccd = str(st.get("SoCMT") or "").strip()
                raw_duong_dan = str(st.get("DuongDanAnh") or "").strip()
                if len(old_madk) < 6 or len(ma_khoa) < 3:
                    continue

                new_madk = old_madk[:-6] + ma_khoa[-3:] + old_madk[-3:]
                legacy_zero_madk = old_madk[:-6] + "000" + old_madk[-3:]

                old_disk_file, old_file_exists = self.resolve_student_image_address(
                    raw_db_path=raw_duong_dan,
                    course_id=ma_khoa,
                    madk=old_madk,
                    alt_madk=legacy_zero_madk,
                    cccd=cccd,
                    disk_index=dest_disk_index,
                    is_source=False,
                )

                new_disk_file = self.get_default_dest_image_path(
                    new_course=ma_khoa,
                    new_madk=new_madk,
                    src_resolved_path=old_disk_file or raw_duong_dan,
                )
                new_db_path = self.get_default_dest_db_image_path(
                    new_course=ma_khoa,
                    new_madk=new_madk,
                    raw_ref_path=raw_duong_dan,
                    src_resolved_path=old_disk_file,
                    default_unc_root=unc_root,
                )

                try:
                    if old_madk != new_madk:
                        exist = conn.query_dicts("SELECT MaDK FROM NguoiLX WHERE MaDK = ?", (new_madk,))
                        if not exist:
                            conn.execute_non_query(
                                f"INSERT INTO NguoiLX (MaDK, {cols_str}) SELECT ?, {cols_str} FROM NguoiLX WHERE MaDK = ?",
                                (new_madk, old_madk),
                                commit=False,
                            )
                        conn.execute_non_query(
                            "UPDATE NguoiLX_HoSo SET MaDK = ?, DuongDanAnh = ? WHERE MaDK = ?",
                            (new_madk, new_db_path, old_madk),
                            commit=False,
                        )
                        for tbl in ("NguoiLX_HinhAnh", "NguoiLX_KhamSucKhoe", "NguoiLX_ChungTu", "DiemSH_ThucHanh"):
                            try:
                                conn.execute_non_query(
                                    f"UPDATE {tbl} SET MaDK = ? WHERE MaDK = ?",
                                    (new_madk, old_madk),
                                    commit=False,
                                )
                            except Exception:
                                pass
                        conn.execute_non_query("DELETE FROM NguoiLX WHERE MaDK = ?", (old_madk,), commit=False)
                        conn.commit()
                    elif raw_duong_dan != new_db_path:
                        conn.execute_non_query(
                            "UPDATE NguoiLX_HoSo SET DuongDanAnh = ? WHERE MaDK = ?",
                            (new_db_path, new_madk),
                            commit=True,
                        )

                    # Đổi tên / copy file ảnh vật lý trên ổ đĩa cho khớp hoàn toàn với MaDK mới
                    if old_file_exists and old_disk_file and not is_http_address(old_disk_file) and os.path.isfile(old_disk_file):
                        if os.path.normpath(old_disk_file).lower() != os.path.normpath(new_disk_file).lower():
                            dest_dir = os.path.dirname(new_disk_file)
                            if dest_dir and not os.path.exists(dest_dir):
                                os.makedirs(dest_dir, exist_ok=True)
                            if os.path.dirname(os.path.normpath(old_disk_file)).lower() == os.path.dirname(os.path.normpath(new_disk_file)).lower():
                                os.replace(old_disk_file, new_disk_file)
                            else:
                                shutil.copy2(old_disk_file, new_disk_file)
                            renamed_img_count += 1

                    success_count += 1
                except Exception as e:
                    conn.rollback()
                    fail_count += 1
                    errors.append(f"Lỗi {old_madk}: {e}")

            try:
                history = self.load_migration_history()
                for h_item in history:
                    if h_item.get("new_course") == course_id:
                        rec_id = h_item.get("record_id", "")
                        saved_students = self.load_migrated_course_students(rec_id)
                        if saved_students:
                            for s_rec in saved_students:
                                cur_m = str(s_rec.get("new_MaDK") or "").strip()
                                if len(cur_m) >= 6 and len(course_id) >= 3:
                                    updated_m = cur_m[:-6] + course_id[-3:] + cur_m[-3:]
                                    s_rec["new_MaDK"] = updated_m
                                    s_rec["dest_path"] = self.get_default_dest_image_path(
                                        new_course=course_id,
                                        new_madk=updated_m,
                                        src_resolved_path=str(s_rec.get("dest_path") or ""),
                                    )
                            self.save_migrated_course_snapshot(
                                old_course=h_item.get("old_course", ""),
                                new_course=course_id,
                                mode=h_item.get("mode", "oto"),
                                students_records=saved_students,
                                stats={
                                    "new_count": h_item.get("new_count", 0),
                                    "updated_count": h_item.get("updated_count", 0),
                                    "copied_img_count": h_item.get("copied_img_count", 0),
                                    "skipped_count": h_item.get("skipped_count", 0),
                                    "fail_count": h_item.get("fail_count", 0),
                                },
                                madk_changed=True,
                            )
            except Exception:
                pass

            return {
                "success": True,
                "message": (
                    f"Đổi Mã ĐK & Đường dẫn/Tên ảnh khóa {course_id} hoàn tất:\n"
                    f"• Hồ sơ cập nhật thành công: {success_count}\n"
                    f"• File ảnh đổi tên theo Mã ĐK mới: {renamed_img_count}\n"
                    f"• Thất bại: {fail_count}"
                ),
                "errors": errors[:10],
            }
        except Exception as e:
            return {"success": False, "message": str(e)}
        finally:
            if conn:
                conn.close()

    def get_course_states(self, course_id: str) -> List[Dict[str, Any]]:
        course_id = course_id.strip()
        if not course_id:
            return []
        conn = None
        try:
            conn = self._open_conn(self.db_config["db_dest"])
            rows = conn.query_dicts(
                """
                SELECT h.TT_XuLy, COUNT(*) AS cnt
                FROM NguoiLX_HoSo h
                WHERE h.MaKhoaHoc = ?
                GROUP BY h.TT_XuLy
                """,
                (course_id,),
            )
            return [{"state": str(r.get("TT_XuLy") or "Chưa có").strip(), "count": r["cnt"]} for r in rows]
        except Exception:
            return []
        finally:
            if conn:
                conn.close()

    def update_state(self, course_id: str, current_state: str, new_state: str) -> Dict[str, Any]:
        course_id = course_id.strip()
        if not course_id:
            return {"success": False, "message": "Vui lòng chọn mã khóa học."}
        conn = None
        try:
            conn = self._open_conn(self.db_config["db_dest"])
            affected = conn.execute_non_query(
                "UPDATE NguoiLX_HoSo SET TT_XuLy = ? WHERE TT_XuLy = ? AND MaKhoaHoc = ?",
                (new_state.strip(), current_state.strip(), course_id),
            )
            return {
                "success": True,
                "message": f"Đã đổi trạng thái từ [{current_state}] sang [{new_state}] cho {affected} hồ sơ của khóa {course_id}.",
            }
        except Exception as e:
            return {"success": False, "message": str(e)}
        finally:
            if conn:
                conn.close()

    def update_from_excel(self, excel_path: str) -> Dict[str, Any]:
        import openpyxl  # type: ignore

        wb = openpyxl.load_workbook(excel_path, data_only=True)
        ws = wb.active
        rows = list(ws.iter_rows(values_only=True))
        if len(rows) < 2:
            return {"success": False, "message": "File Excel trống."}

        headers = [str(h or "").strip() for h in rows[0]]
        data_dicts = [dict(zip(headers, r)) for r in rows[1:]]

        conn = None
        try:
            conn = self._open_conn(self.db_config["db_dest"])
            try:
                conn.execute_non_query("ALTER TABLE NguoiLX_HoSo ALTER COLUMN SoGiayCNTN nvarchar(50)")
            except Exception:
                pass

            updated = 0
            not_found = 0
            err_count = 0
            errors: List[str] = []

            for row in data_dicts:
                madk = str(row.get("Mã đăng ký") or "").strip()
                socmt = str(row.get("Số chứng minh") or "").strip()
                if not madk and not socmt:
                    continue

                so_so = str(row.get("Số sổ CNTN") or "").strip() or None
                so_qd = str(row.get("Số QĐ") or "").strip() or None
                so_cntn = str(row.get("Số CNTN") or "").strip() or None
                ngay_vao_so = row.get("Ngày vào Sổ CNTN")
                ngay_qd = row.get("Ngày QĐ")
                ngay_in = row.get("Ngày tháng năm")

                final_madk = madk
                if not final_madk and socmt:
                    found = conn.query_dicts("SELECT MaDK FROM NguoiLX WHERE SoCMT = ?", (socmt,))
                    if found:
                        final_madk = found[0]["MaDK"]

                if not final_madk:
                    not_found += 1
                    continue

                try:
                    affected = conn.execute_non_query(
                        """
                        UPDATE NguoiLX_HoSo
                        SET SoSoTN = ?, SoQuyetDinhTN = ?, SoGiayCNTN = ?,
                            NgayVaoSoTN = ?, NgayRaQDTN = ?, NgayInGiayTN = ?,
                            TT_XuLy = '13'
                        WHERE MaDK = ?
                        """,
                        (so_so, so_qd, so_cntn, ngay_vao_so, ngay_qd, ngay_in, final_madk),
                    )
                    if affected > 0:
                        updated += 1
                    else:
                        not_found += 1
                except Exception as e:
                    err_count += 1
                    errors.append(f"Lỗi CMND {socmt}: {e}")

            return {
                "success": True,
                "message": f"Cập nhật từ Excel hoàn tất! Thành công: {updated}, Không tìm thấy: {not_found}, Lỗi: {err_count}.",
                "errors": errors[:10],
            }
        except Exception as e:
            return {"success": False, "message": str(e)}
        finally:
            if conn:
                conn.close()
