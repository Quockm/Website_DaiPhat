# -*- coding: utf-8 -*-
r"""
Phần mềm Desktop Python: Chuyển đổi Dữ liệu & Xem / Đối chiếu Ảnh Trực tiếp Học viên
(Từ Phần mềm Mới CDB sang Phần mềm Cũ CSĐT - gplx_csdt)
- Kết nối trực tiếp tới địa chỉ ảnh của học viên (DuongDanAnh / Ổ đĩa Máy chủ D:\ / UNC / URL) thay vì đọc XML.
- Mở Fullscreen / Maximized mặc định, hỗ trợ phím tắt F11 (Toàn màn hình), F5 (Làm mới).
- Giao diện gọn gàng, cột bảng tự giãn theo nội dung, có chế độ Xem Lưới Ảnh (Gallery) cả khóa.
- Lưu trữ tự động lịch sử & chi tiết hồ sơ các khóa học đã chuyển.
"""

import ctypes
import datetime
import io
import os
import subprocess
import sys
import threading
import tkinter as tk
import tkinter.font as tkfont
from tkinter import filedialog, messagebox, ttk
from typing import Any, Dict, List, Optional, Tuple

# ==============================================================================
# BẬT CHẾ ĐỘ HIGH-DPI AWARENESS TRÊN WINDOWS (CHỐNG MỜ GIAO DIỆN & FONT CHỮ)
# ==============================================================================
if sys.platform == "win32":
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        try:
            ctypes.windll.shcore.SetProcessDpiAwareness(1)
        except Exception:
            try:
                ctypes.windll.user32.SetProcessDPIAware()
            except Exception:
                pass

from db_service import (
    MigrationService,
    compare_two_image_bytes,
    is_http_address,
    load_env_defaults,
    read_student_image_bytes,
)
from graduation_panel import GraduationUpdaterPanel

STATE_LABELS = {
    "11": "11 (BC1 - Ô tô)",
    "12": "12 (BC2 - Ô tô)",
    "13": "13 (Tốt nghiệp - Ô tô)",
    "03": "03 (BC1 - Mô tô)",
    "04": "04 (BC2 - Mô tô)",
    "08": "08 (QĐ SH - Mô tô)",
    "09": "09 (Tốt nghiệp - Mô tô)",
}

FILTER_OPTIONS = [
    ("ALL", "Tất cả học viên"),
    ("MATCH", "✅ Giống nhau"),
    ("MISMATCH", "⚠️ Khác ảnh"),
    ("MISSING_DEST", "❌ Thiếu ảnh PM Cũ"),
    ("MISSING_BOTH", "❌ Không thấy ảnh"),
    ("NOT_MIGRATED", "🆕 Chưa chuyển"),
]

IMAGE_SIZE_PRESETS: List[Tuple[str, Tuple[int, int]]] = [
    ("Tự động vừa khung (Auto-Fit)", (0, 0)),
    ("Cỡ Lớn (280 x 360 px)", (280, 360)),
    ("Cỡ Vừa (230 x 300 px)", (230, 300)),
    ("Cỡ Nhỏ (190 x 250 px)", (190, 250)),
]


def extract_course_code(raw_val: str) -> str:
    """Tách mã khóa học nếu người dùng chọn từ Combobox dạng '79162K260001 (120 HV - B2)'."""
    val = (raw_val or "").strip()
    if " (" in val:
        return val.split(" (", 1)[0].strip()
    return val


class MigrateDesktopApp(tk.Tk):
    def __init__(self):
        super().__init__()

        self.title("Chuyển Đổi Dữ Liệu & Xem / Đối Chiếu Ảnh Trực Tiếp (PM Mới ➔ PM Cũ CSĐT)")

        # Thiết lập mở Fullscreen (Maximized) mặc định trên Windows
        sw = self.winfo_screenwidth()
        sh = self.winfo_screenheight()
        self.geometry(f"{sw}x{sh}+0+0")
        self.minsize(1100, 680)
        self.configure(bg="#f1f5f9")
        self.is_borderless_fullscreen = False
        try:
            self.state("zoomed")
        except Exception:
            try:
                self.attributes("-zoomed", True)
            except Exception:
                pass

        # Phím tắt toàn cục
        self.bind("<F11>", lambda _e: self.on_toggle_fullscreen())
        self.bind("<Escape>", lambda _e: self.on_exit_borderless_fullscreen())
        self.bind("<F5>", lambda _e: self.on_load_both_course_lists())

        # Xác định thư mục gốc của dự án
        self.script_dir = os.path.dirname(os.path.abspath(__file__))
        self.project_root = os.path.dirname(self.script_dir)
        self.env_defaults = load_env_defaults(self.project_root)

        # Biến trạng thái cấu hình DB & Địa chỉ ổ đĩa ảnh máy chủ
        self.mode_var = tk.StringVar(value="oto")  # "moto" | "oto"
        self.server_var = tk.StringVar(value=self.env_defaults["server"])
        self.port_var = tk.StringVar(value=self.env_defaults["port"])
        self.user_var = tk.StringVar(value=self.env_defaults["user"])
        self.pass_var = tk.StringVar(value=self.env_defaults["password"])
        self.db_moto_var = tk.StringVar(value=self.env_defaults["db_moto"])
        self.db_oto_var = tk.StringVar(value=self.env_defaults["db_oto"])
        self.db_dest_var = tk.StringVar(value=self.env_defaults["db_dest"])
        self.server_drive_var = tk.StringVar(value=self.env_defaults.get("server_drive", "D:\\"))
        self.custom_src_img_dir_var = tk.StringVar(value=self.env_defaults.get("custom_src_img_dir", ""))
        self.custom_dest_img_dir_var = tk.StringVar(value=self.env_defaults.get("custom_dest_img_dir", ""))
        self.show_conn_panel = False

        # Danh sách khóa học đang có trên PM Mới và PM Cũ
        self.source_courses_data: List[Dict[str, Any]] = []
        self.dest_courses_data: List[Dict[str, Any]] = []
        self.src_course_search_var = tk.StringVar(value="")
        self.dest_course_search_var = tk.StringVar(value="")
        self.img_tab_course_search_var = tk.StringVar(value="")

        # Dữ liệu mapping khóa học
        self.mappings: List[Dict[str, str]] = [
            {"oldCourse": "79162K260001", "newCourse": "79106K26A048"}
        ]
        self.old_course_var = tk.StringVar(value="79162K260001")
        self.new_course_var = tk.StringVar(value="79106K26A048")
        self.old_course_var.trace_add("write", lambda *_: self._update_pair_banner())
        self.new_course_var.trace_add("write", lambda *_: self._update_pair_banner())

        # Dữ liệu Tab 2: Xem & Đối chiếu Hình ảnh Trực tiếp
        self.view_mode: str = "compare"  # "source" | "dest" | "compare"
        self.preview_course_id: str = ""
        self.preview_source_course_id: str = ""
        self.preview_students: List[Dict[str, Any]] = []
        self.filtered_students: List[Dict[str, Any]] = []
        self.search_var = tk.StringVar(value="")
        self.status_filter_var = tk.StringVar(value="ALL")
        self.img_size_mode_var = tk.StringVar(value=IMAGE_SIZE_PRESETS[0][0])
        self.current_img_size: Tuple[int, int] = IMAGE_SIZE_PRESETS[0][1]

        # Giữ tham chiếu PhotoImage & bytes cho khung so sánh ảnh
        self.photo_src_ref = None
        self.photo_dest_ref = None
        self.photo_diff_ref = None
        self.current_src_bytes: Optional[bytes] = None
        self.current_dest_bytes: Optional[bytes] = None
        self.selected_student: Optional[Dict[str, Any]] = None
        self._resize_job = None

        # Chế độ so sánh trực quan 2 ảnh: "side_by_side" | "diff_map" | "blink"
        self.compare_visual_mode_var = tk.StringVar(value="side_by_side")
        self.blink_auto_var = tk.BooleanVar(value=False)
        self.blink_showing_dest: bool = False
        self._blink_job = None
        self._filter_pill_btns: Dict[str, tk.Button] = {}

        # Biến Tab 3: Công cụ tiện ích
        self.util_course_var = tk.StringVar(value="79106K26A048")
        self.from_state_var = tk.StringVar(value="13")
        self.to_state_var = tk.StringVar(value="11")

        # Biến Tab 4: Lịch sử & Dữ liệu đã chuyển
        self.history_records: List[Dict[str, Any]] = []
        self.selected_history_meta: Optional[Dict[str, Any]] = None
        self.history_students: List[Dict[str, Any]] = []
        self.history_student_search_var = tk.StringVar(value="")

        # Tải lại cấu hình đã lưu
        self._load_persisted_app_state()

        self._setup_styles()
        self._build_ui()
        self._refresh_mapping_tree()
        self._refresh_history_tab()
        self._update_pair_banner()

        # Tự động tải danh sách khóa học sau khi giao diện hiển thị
        self.after(250, self.on_load_both_course_lists)

    # ==================================================================
    # CHẾ ĐỘ TOÀN MÀN HÌNH (FULLSCREEN / MAXIMIZED)
    # ==================================================================
    def on_toggle_fullscreen(self):
        self.is_borderless_fullscreen = not self.is_borderless_fullscreen
        self.attributes("-fullscreen", self.is_borderless_fullscreen)
        if hasattr(self, "btn_fullscreen"):
            if self.is_borderless_fullscreen:
                self.btn_fullscreen.configure(text="🗗 Cửa sổ (F11)", bg="#be123c")
            else:
                self.btn_fullscreen.configure(text="⛶ Fullscreen (F11)", bg="#334155")
                try:
                    self.state("zoomed")
                except Exception:
                    pass

    def on_exit_borderless_fullscreen(self):
        if self.is_borderless_fullscreen:
            self.is_borderless_fullscreen = False
            self.attributes("-fullscreen", False)
            if hasattr(self, "btn_fullscreen"):
                self.btn_fullscreen.configure(text="⛶ Fullscreen (F11)", bg="#334155")
            try:
                self.state("zoomed")
            except Exception:
                pass

    def on_toggle_conn_panel(self):
        self.show_conn_panel = not self.show_conn_panel
        if self.show_conn_panel:
            self.conn_frame.pack(fill="x", padx=10, pady=(4, 2), before=self.notebook)
            self.btn_toggle_conn.configure(text="🔼 Ẩn Cấu hình", bg="#4f46e5")
        else:
            self.conn_frame.pack_forget()
            self.btn_toggle_conn.configure(text="⚙️ Cấu hình SQL & Ổ Ảnh", bg="#334155")

    def _load_persisted_app_state(self):
        try:
            srv = self._get_service()
            st = srv.load_app_state()
            saved_maps = st.get("mappings")
            if isinstance(saved_maps, list) and saved_maps:
                self.mappings = saved_maps
                self.old_course_var.set(saved_maps[0].get("oldCourse", "79162K260001"))
                self.new_course_var.set(saved_maps[0].get("newCourse", "79106K26A048"))
                self.util_course_var.set(saved_maps[0].get("newCourse", "79106K26A048"))
            if st.get("mode") in ("oto", "moto"):
                self.mode_var.set(st["mode"])
            if st.get("server_drive"):
                self.server_drive_var.set(st["server_drive"])
            if "custom_src_img_dir" in st:
                self.custom_src_img_dir_var.set(st.get("custom_src_img_dir") or "")
            if "custom_dest_img_dir" in st:
                self.custom_dest_img_dir_var.set(st.get("custom_dest_img_dir") or "")
        except Exception:
            pass

    def _save_persisted_app_state(self):
        try:
            srv = self._get_service()
            srv.save_app_state(
                self.mappings,
                mode=self.mode_var.get(),
                server_drive=self.server_drive_var.get(),
                custom_src_img_dir=self.custom_src_img_dir_var.get(),
                custom_dest_img_dir=self.custom_dest_img_dir_var.get(),
            )
        except Exception:
            pass

    def _get_service(self) -> MigrationService:
        cfg = {
            "server": self.server_var.get(),
            "port": self.port_var.get(),
            "user": self.user_var.get(),
            "password": self.pass_var.get(),
            "db_moto": self.db_moto_var.get(),
            "db_oto": self.db_oto_var.get(),
            "db_dest": self.db_dest_var.get(),
            "server_drive": self.server_drive_var.get(),
            "custom_src_img_dir": self.custom_src_img_dir_var.get(),
            "custom_dest_img_dir": self.custom_dest_img_dir_var.get(),
        }
        return MigrationService(cfg, self.project_root)

    def _setup_styles(self):
        style = ttk.Style(self)
        if "clam" in style.theme_names():
            style.theme_use("clam")

        style.configure("TFrame", background="#f1f5f9")
        style.configure("Card.TFrame", background="#ffffff", relief="solid", borderwidth=1)
        style.configure("TLabelframe", background="#ffffff", relief="solid", borderwidth=1)
        style.configure(
            "TLabelframe.Label",
            background="#ffffff",
            foreground="#0f172a",
            font=("Segoe UI", 9, "bold"),
        )
        style.configure("TLabel", background="#ffffff", foreground="#1e293b", font=("Segoe UI", 9))
        style.configure("Header.TLabel", background="#0f172a", foreground="#ffffff", font=("Segoe UI", 11, "bold"))
        style.configure("TButton", font=("Segoe UI", 9, "bold"), padding=(8, 4))
        style.configure("Primary.TButton", background="#4f46e5", foreground="#ffffff")
        style.map("Primary.TButton", background=[("active", "#4338ca"), ("disabled", "#94a3b8")])
        style.configure("Success.TButton", background="#059669", foreground="#ffffff")
        style.map("Success.TButton", background=[("active", "#047857"), ("disabled", "#94a3b8")])
        style.configure("Warning.TButton", background="#d97706", foreground="#ffffff")
        style.map("Warning.TButton", background=[("active", "#b45309"), ("disabled", "#94a3b8")])
        self._font_cell = tkfont.Font(family="Segoe UI", size=10)
        self._font_hdr = tkfont.Font(family="Segoe UI", size=10, weight="bold")
        self._auto_fit_trees: List[ttk.Treeview] = []

        line_h = max(18, self._font_cell.metrics("linespace"))
        row_h = max(38, int(line_h * 1.9))

        style.configure(
            "Treeview",
            font=("Segoe UI", 10),
            rowheight=row_h,
            background="#ffffff",
            fieldbackground="#ffffff",
            foreground="#0f172a",
        )
        style.map(
            "Treeview",
            background=[("selected", "#dbeafe")],
            foreground=[("selected", "#1e3a8a")],
        )
        style.configure(
            "Treeview.Heading",
            font=("Segoe UI", 10, "bold"),
            background="#e2e8f0",
            foreground="#0f172a",
            padding=(8, 8),
        )
        style.configure("TNotebook", background="#f1f5f9", tabmargins=[2, 4, 2, 0])
        style.configure("TNotebook.Tab", font=("Segoe UI", 9, "bold"), padding=(14, 6))
        style.map(
            "TNotebook.Tab",
            background=[("selected", "#ffffff"), ("!selected", "#cbd5e1")],
            foreground=[("selected", "#4f46e5"), ("!selected", "#334155")],
        )

    def _register_tree_auto_fit(
        self,
        tree: ttk.Treeview,
        flex_cols: Tuple[str, ...] = (),
        max_col_width: int = 560,
    ):
        tree._flex_cols = flex_cols  # type: ignore
        tree._max_col_w = max_col_width  # type: ignore
        tree._last_fit_w = 0  # type: ignore
        tree._fit_job = None  # type: ignore
        self._auto_fit_trees.append(tree)

        def _on_tree_configure(event):
            new_w = getattr(event, "width", 0)
            if new_w > 60 and abs(new_w - getattr(tree, "_last_fit_w", 0)) > 8:
                tree._last_fit_w = new_w  # type: ignore
                if getattr(tree, "_fit_job", None):
                    self.after_cancel(tree._fit_job)  # type: ignore
                tree._fit_job = self.after(80, lambda: self._autofit_tree_columns(tree))  # type: ignore

        tree.bind("<Configure>", _on_tree_configure)

    def _autofit_tree_columns(
        self,
        tree: ttk.Treeview,
        flex_cols: Optional[Tuple[str, ...]] = None,
        max_col_width: Optional[int] = None,
    ):
        cols = tree["columns"]
        if not cols:
            return

        if flex_cols is None:
            flex_cols = getattr(tree, "_flex_cols", ())
        if max_col_width is None:
            max_col_width = getattr(tree, "_max_col_w", 560)

        children = tree.get_children()
        sample_items = children if len(children) <= 300 else children[:250] + children[-50:]
        rows_values = [tree.item(iid, "values") for iid in sample_items]

        col_widths: Dict[str, int] = {}
        for idx, col in enumerate(cols):
            hdr_text = str(tree.heading(col, "text") or "")
            max_px = self._font_hdr.measure(hdr_text) + 24

            col_strings = []
            for r in rows_values:
                if idx < len(r) and r[idx] is not None:
                    s = str(r[idx])
                    if s:
                        col_strings.append(s)

            if col_strings:
                col_strings.sort(key=len, reverse=True)
                for s in col_strings[:20]:
                    px = self._font_cell.measure(s) + 24
                    if px > max_px:
                        max_px = px

            col_widths[col] = max(36, min(max_col_width, max_px))

        try:
            avail_w = tree.winfo_width() - 4
        except Exception:
            avail_w = 0

        total_w = sum(col_widths.values())
        if avail_w > total_w and total_w > 0:
            extra = avail_w - total_w
            targets = [c for c in (flex_cols or ()) if c in col_widths] or [cols[-1]]
            per_col = extra // len(targets)
            rem = extra % len(targets)
            for i, c in enumerate(targets):
                col_widths[c] += per_col + (1 if i < rem else 0)

        for col in cols:
            w = col_widths[col]
            tree.column(col, width=w, minwidth=min(w, 44), stretch=False)

    def _on_tab_changed(self, _event=None):
        for tree in getattr(self, "_auto_fit_trees", []):
            try:
                if tree.winfo_ismapped():
                    self.after(40, lambda t=tree: self._autofit_tree_columns(t))
            except Exception:
                pass

    def _build_ui(self):
        # 1. Thanh Điều Khiển Trên Cùng
        header = tk.Frame(self, bg="#0f172a", padx=10, pady=6)
        header.pack(fill="x", side="top")

        right_ctrl = tk.Frame(header, bg="#0f172a")
        right_ctrl.pack(side="right")

        mode_box = tk.Frame(right_ctrl, bg="#1e293b", padx=6, pady=2)
        mode_box.pack(side="left", padx=(0, 6))
        tk.Label(mode_box, text="Hệ:", bg="#1e293b", fg="#cbd5e1", font=("Segoe UI", 9, "bold")).pack(
            side="left", padx=(0, 4)
        )
        tk.Radiobutton(
            mode_box,
            text="🚗 Ô tô",
            variable=self.mode_var,
            value="oto",
            command=self._on_mode_changed,
            bg="#1e293b",
            fg="#ffffff",
            selectcolor="#4f46e5",
            activebackground="#1e293b",
            activeforeground="#ffffff",
            font=("Segoe UI", 9, "bold"),
            cursor="hand2",
        ).pack(side="left", padx=2)
        tk.Radiobutton(
            mode_box,
            text="🏍️ Mô tô",
            variable=self.mode_var,
            value="moto",
            command=self._on_mode_changed,
            bg="#1e293b",
            fg="#ffffff",
            selectcolor="#4f46e5",
            activebackground="#1e293b",
            activeforeground="#ffffff",
            font=("Segoe UI", 9, "bold"),
            cursor="hand2",
        ).pack(side="left", padx=2)

        tk.Button(
            right_ctrl,
            text="🔄 Làm mới (F5)",
            command=self.on_load_both_course_lists,
            bg="#059669",
            fg="#ffffff",
            activebackground="#047857",
            activeforeground="#ffffff",
            font=("Segoe UI", 9, "bold"),
            relief="flat",
            padx=8,
            pady=3,
            cursor="hand2",
        ).pack(side="left", padx=3)

        self.btn_toggle_conn = tk.Button(
            right_ctrl,
            text="⚙️ Cấu hình SQL & Ổ Ảnh",
            command=self.on_toggle_conn_panel,
            bg="#334155",
            fg="#ffffff",
            activebackground="#475569",
            activeforeground="#ffffff",
            font=("Segoe UI", 9, "bold"),
            relief="flat",
            padx=8,
            pady=3,
            cursor="hand2",
        )
        self.btn_toggle_conn.pack(side="left", padx=3)

        self.btn_fullscreen = tk.Button(
            right_ctrl,
            text="⛶ Fullscreen (F11)",
            command=self.on_toggle_fullscreen,
            bg="#334155",
            fg="#ffffff",
            activebackground="#475569",
            activeforeground="#ffffff",
            font=("Segoe UI", 9, "bold"),
            relief="flat",
            padx=8,
            pady=3,
            cursor="hand2",
        )
        self.btn_fullscreen.pack(side="left", padx=(3, 0))

        # Góc Trái: Tên phần mềm & Trạng thái kết nối SQL + Ổ đĩa ảnh
        title_row = tk.Frame(header, bg="#0f172a")
        title_row.pack(side="left", fill="x")
        ttk.Label(
            title_row,
            text="CHUYỂN DỮ LIỆU & ĐỐI CHIẾU ẢNH TRỰC TIẾP (PM MỚI ➔ PM CŨ)",
            style="Header.TLabel",
        ).pack(side="left")

        self.conn_status_lbl = tk.Label(
            title_row,
            text="⏳ Đang kết nối...",
            bg="#1e293b",
            fg="#38bdf8",
            font=("Segoe UI", 9, "bold"),
            padx=8,
            pady=2,
        )
        self.conn_status_lbl.pack(side="left", padx=(10, 4))

        self.drive_status_lbl = tk.Label(
            title_row,
            text="🖴 Ổ ảnh D:\\",
            bg="#1e293b",
            fg="#a7f3d0",
            font=("Segoe UI", 9, "bold"),
            padx=8,
            pady=2,
            cursor="hand2",
        )
        self.drive_status_lbl.pack(side="left", padx=(2, 0))
        self.drive_status_lbl.bind("<Button-1>", lambda _e: self.on_toggle_conn_panel())

        # 2. Thanh cấu hình kết nối SQL Server & Địa chỉ gốc ổ đĩa ảnh máy chủ
        self.conn_frame = ttk.LabelFrame(
            self,
            text=" Cấu hình Kết nối SQL Server & Địa chỉ Ổ đĩa Ảnh Máy chủ (D:\\) ",
            padding=(10, 6),
        )

        ttk.Label(self.conn_frame, text="Server IP:").grid(row=0, column=0, sticky="w", padx=(0, 4))
        ttk.Entry(self.conn_frame, textvariable=self.server_var, width=15, font=("Segoe UI", 9)).grid(
            row=0, column=1, padx=(0, 10), sticky="w"
        )

        ttk.Label(self.conn_frame, text="Port:").grid(row=0, column=2, sticky="w", padx=(0, 4))
        ttk.Entry(self.conn_frame, textvariable=self.port_var, width=6, font=("Segoe UI", 9)).grid(
            row=0, column=3, padx=(0, 10), sticky="w"
        )

        ttk.Label(self.conn_frame, text="User:").grid(row=0, column=4, sticky="w", padx=(0, 4))
        ttk.Entry(self.conn_frame, textvariable=self.user_var, width=10, font=("Segoe UI", 9)).grid(
            row=0, column=5, padx=(0, 10), sticky="w"
        )

        ttk.Label(self.conn_frame, text="Pass:").grid(row=0, column=6, sticky="w", padx=(0, 4))
        ttk.Entry(self.conn_frame, textvariable=self.pass_var, show="*", width=12, font=("Segoe UI", 9)).grid(
            row=0, column=7, padx=(0, 10), sticky="w"
        )

        ttk.Label(self.conn_frame, text="DB Đích:").grid(row=0, column=8, sticky="w", padx=(0, 4))
        ttk.Entry(self.conn_frame, textvariable=self.db_dest_var, width=12, font=("Segoe UI", 9)).grid(
            row=0, column=9, padx=(0, 10), sticky="w"
        )

        ttk.Button(
            self.conn_frame,
            text="🔌 Kiểm tra kết nối",
            style="Primary.TButton",
            command=self.on_test_connection,
        ).grid(row=0, column=10, padx=4, sticky="ew")

        # Hàng 2: Cấu hình Ổ đĩa ảnh máy chủ (D:\) và Thư mục ảnh tùy chọn
        ttk.Label(self.conn_frame, text="Ổ đĩa Máy chủ:").grid(row=1, column=0, sticky="w", padx=(0, 4), pady=(5, 0))
        drv_box = tk.Frame(self.conn_frame, bg="#ffffff")
        drv_box.grid(row=1, column=1, columnspan=2, sticky="ew", padx=(0, 8), pady=(5, 0))
        ttk.Entry(drv_box, textvariable=self.server_drive_var, width=14, font=("Segoe UI", 9, "bold")).pack(
            side="left", fill="x", expand=True
        )
        ttk.Button(
            drv_box,
            text="📁",
            command=lambda: self.on_browse_image_dir(target="drive"),
        ).pack(side="left", padx=(2, 0))

        ttk.Label(self.conn_frame, text="Thư mục ảnh PM Mới (tùy chọn):").grid(
            row=1, column=3, columnspan=2, sticky="e", padx=(0, 4), pady=(5, 0)
        )
        src_dir_box = tk.Frame(self.conn_frame, bg="#ffffff")
        src_dir_box.grid(row=1, column=5, columnspan=2, sticky="ew", padx=(0, 8), pady=(5, 0))
        ttk.Entry(src_dir_box, textvariable=self.custom_src_img_dir_var, width=18, font=("Segoe UI", 9)).pack(
            side="left", fill="x", expand=True
        )
        ttk.Button(
            src_dir_box,
            text="📁",
            command=lambda: self.on_browse_image_dir(target="src"),
        ).pack(side="left", padx=(2, 0))

        ttk.Label(self.conn_frame, text="Thư mục ảnh PM Cũ (tùy chọn):").grid(
            row=1, column=7, sticky="e", padx=(0, 4), pady=(5, 0)
        )
        dest_dir_box = tk.Frame(self.conn_frame, bg="#ffffff")
        dest_dir_box.grid(row=1, column=8, columnspan=2, sticky="ew", padx=(0, 8), pady=(5, 0))
        ttk.Entry(dest_dir_box, textvariable=self.custom_dest_img_dir_var, width=18, font=("Segoe UI", 9)).pack(
            side="left", fill="x", expand=True
        )
        ttk.Button(
            dest_dir_box,
            text="📁",
            command=lambda: self.on_browse_image_dir(target="dest"),
        ).pack(side="left", padx=(2, 0))

        ttk.Button(
            self.conn_frame,
            text="💾 Lưu Cấu Hình",
            style="Success.TButton",
            command=self.on_save_and_apply_config,
        ).grid(row=1, column=10, padx=4, pady=(5, 0), sticky="ew")

        # 3. Notebook 4 Tab
        self.notebook = ttk.Notebook(self)
        self.notebook.pack(fill="both", expand=True, padx=8, pady=(4, 6))

        self.tab_courses_migrate = ttk.Frame(self.notebook)
        self.tab_image_viewer = ttk.Frame(self.notebook)
        self.tab_utilities = ttk.Frame(self.notebook)
        self.tab_saved_history = ttk.Frame(self.notebook)

        self.notebook.add(self.tab_courses_migrate, text=" 📋 1. Khóa Học & Chuyển Dữ Liệu ")
        self.notebook.add(self.tab_image_viewer, text=" 🖼 2. Xem & Đối Chiếu Ảnh Trực Tiếp ")
        self.notebook.add(self.tab_utilities, text=" 🎓 3. Quản Lý & Xét Tốt Nghiệp GPLX (Hậu Xử Lý) ")
        self.notebook.add(self.tab_saved_history, text=" 💾 4. Lịch Sử Đã Chuyển ")
        self.notebook.bind("<<NotebookTabChanged>>", self._on_tab_changed)

        self._build_tab_courses_and_migrate()
        self._build_tab_image_viewer()
        self._build_tab_utilities()
        self._build_tab_saved_history()

    def on_browse_image_dir(self, target: str = "drive"):
        cur = (
            self.server_drive_var.get()
            if target == "drive"
            else (self.custom_src_img_dir_var.get() if target == "src" else self.custom_dest_img_dir_var.get())
        )
        initial = cur if (cur and os.path.isdir(cur)) else "D:\\"
        chosen = filedialog.askdirectory(title="Chọn ổ đĩa hoặc thư mục chứa ảnh học viên", initialdir=initial)
        if chosen:
            norm = os.path.normpath(chosen)
            if len(norm) == 2 and norm.endswith(":"):
                norm += "\\"
            if target == "drive":
                self.server_drive_var.set(norm)
            elif target == "src":
                self.custom_src_img_dir_var.set(norm)
            else:
                self.custom_dest_img_dir_var.set(norm)
            self.on_save_and_apply_config()

    def on_save_and_apply_config(self):
        self._save_persisted_app_state()
        srv = self._get_service()
        drv_ok, drv_msg = srv.check_image_drive_status()
        self.drive_status_lbl.configure(
            text=drv_msg,
            fg="#34d399" if drv_ok else "#fbbf24",
        )
        self.append_log(f"Đã lưu cấu hình kết nối ảnh: {drv_msg}")
        if self.preview_students:
            if self.view_mode == "compare":
                self.on_compare_images()
            else:
                self.on_preview_course(is_source=(self.view_mode == "source"))

    def _on_mode_changed(self):
        self._save_persisted_app_state()
        self.on_load_both_course_lists()

    def _update_pair_banner(self):
        if hasattr(self, "pair_banner_lbl"):
            old_c = extract_course_code(self.old_course_var.get()) or "(Chưa chọn)"
            new_c = extract_course_code(self.new_course_var.get()) or "(Chưa chọn)"
            mode_txt = "MÔ TÔ" if self.mode_var.get() == "moto" else "Ô TÔ"
            self.pair_banner_lbl.configure(
                text=f"HỆ {mode_txt}  •  🟦 PM MỚI [{old_c}]   ━━➔   🟩 PM CŨ [{new_c}]"
            )

    # ==================================================================
    # TAB 1: DANH SÁCH KHÓA HỌC & CHUYỂN DỮ LIỆU
    # ==================================================================
    def _build_tab_courses_and_migrate(self):
        v_paned = ttk.PanedWindow(self.tab_courses_migrate, orient="vertical")
        v_paned.pack(fill="both", expand=True, pady=4, padx=4)

        # --- NỬA TRÊN: 2 BẢNG DANH SÁCH KHÓA HỌC ---
        courses_top_frame = ttk.Frame(v_paned)
        v_paned.add(courses_top_frame, weight=6)

        courses_split = tk.Frame(courses_top_frame, bg="#f1f5f9")
        courses_split.pack(fill="both", expand=True)
        courses_split.columnconfigure(0, weight=1, uniform="course_cols")
        courses_split.columnconfigure(1, weight=1, uniform="course_cols")
        courses_split.rowconfigure(0, weight=1)

        # 1A. Bảng Trái: Khóa Học PM Mới
        src_course_card = ttk.LabelFrame(
            courses_split,
            text=" 🟦 1. Danh Sách Khóa Học PM Mới (Nguồn) — Nhấp đúp để so sánh ảnh ",
            padding=6,
        )
        src_course_card.grid(row=0, column=0, sticky="nsew", padx=(0, 4), pady=(0, 2))

        src_filter_bar = tk.Frame(src_course_card, bg="#ffffff")
        src_filter_bar.pack(fill="x", pady=(0, 4))
        self.src_course_count_lbl = tk.Label(
            src_filter_bar,
            text="0 khóa",
            bg="#eff6ff",
            fg="#1d4ed8",
            font=("Segoe UI", 9, "bold"),
            padx=8,
            pady=2,
        )
        self.src_course_count_lbl.pack(side="right", padx=(4, 0))

        tk.Label(src_filter_bar, text="🔍 Tìm khóa:", bg="#ffffff", font=("Segoe UI", 9, "bold")).pack(side="left")
        ttk.Entry(src_filter_bar, textvariable=self.src_course_search_var, width=24, font=("Segoe UI", 9)).pack(
            side="left", padx=6, fill="x", expand=True
        )
        self.src_course_search_var.trace_add("write", lambda *_: self._render_source_courses_tree())

        src_tree_box = tk.Frame(src_course_card, bg="#ffffff")
        src_tree_box.pack(fill="both", expand=True)

        sc_cols = ("stt", "course_id", "course_name", "hang", "student_count", "migrated")
        self.src_courses_tree = ttk.Treeview(
            src_tree_box, columns=sc_cols, show="headings", height=6, selectmode="browse"
        )
        self.src_courses_tree.heading("stt", text="#")
        self.src_courses_tree.heading("course_id", text="Mã Khóa (PM Mới)")
        self.src_courses_tree.heading("course_name", text="Tên Khóa")
        self.src_courses_tree.heading("hang", text="Hạng")
        self.src_courses_tree.heading("student_count", text="Số HV")
        self.src_courses_tree.heading("migrated", text="Trạng Thái Chuyển")

        self.src_courses_tree.column("stt", width=36, stretch=False, anchor="center")
        self.src_courses_tree.column("course_id", width=130, stretch=False, anchor="w")
        self.src_courses_tree.column("course_name", width=120, stretch=True, anchor="w")
        self.src_courses_tree.column("hang", width=55, stretch=False, anchor="center")
        self.src_courses_tree.column("student_count", width=60, stretch=False, anchor="center")
        self.src_courses_tree.column("migrated", width=150, stretch=True, anchor="w")
        self.src_courses_tree.tag_configure("MIGRATED", background="#ecfdf5", foreground="#065f46")

        sc_y = ttk.Scrollbar(src_tree_box, orient="vertical", command=self.src_courses_tree.yview)
        sc_x = ttk.Scrollbar(src_tree_box, orient="horizontal", command=self.src_courses_tree.xview)
        self.src_courses_tree.configure(yscrollcommand=sc_y.set, xscrollcommand=sc_x.set)
        self.src_courses_tree.grid(row=0, column=0, sticky="nsew")
        sc_y.grid(row=0, column=1, sticky="ns")
        sc_x.grid(row=1, column=0, sticky="ew")
        src_tree_box.rowconfigure(0, weight=1)
        src_tree_box.columnconfigure(0, weight=1)
        self.src_courses_tree.bind("<<TreeviewSelect>>", self.on_select_source_course_from_list)
        self.src_courses_tree.bind("<Double-1>", lambda _e: self.on_smart_open_course_images(is_source=True))
        self._register_tree_auto_fit(self.src_courses_tree, flex_cols=("course_name", "migrated"))

        # 1B. Bảng Phải: Khóa Học PM Cũ
        dest_course_card = ttk.LabelFrame(
            courses_split,
            text=" 🟩 2. Danh Sách Khóa Học PM Cũ (Đích - CSĐT) — Nhấp đúp để so sánh ảnh ",
            padding=6,
        )
        dest_course_card.grid(row=0, column=1, sticky="nsew", padx=(4, 0), pady=(0, 2))

        dest_filter_bar = tk.Frame(dest_course_card, bg="#ffffff")
        dest_filter_bar.pack(fill="x", pady=(0, 4))
        self.dest_course_count_lbl = tk.Label(
            dest_filter_bar,
            text="0 khóa",
            bg="#ecfdf5",
            fg="#047857",
            font=("Segoe UI", 9, "bold"),
            padx=8,
            pady=2,
        )
        self.dest_course_count_lbl.pack(side="right", padx=(4, 0))

        tk.Label(dest_filter_bar, text="🔍 Tìm khóa:", bg="#ffffff", font=("Segoe UI", 9, "bold")).pack(side="left")
        ttk.Entry(dest_filter_bar, textvariable=self.dest_course_search_var, width=24, font=("Segoe UI", 9)).pack(
            side="left", padx=6, fill="x", expand=True
        )
        self.dest_course_search_var.trace_add("write", lambda *_: self._render_dest_courses_tree())

        dest_tree_box = tk.Frame(dest_course_card, bg="#ffffff")
        dest_tree_box.pack(fill="both", expand=True)

        dc_cols = ("stt", "course_id", "course_name", "hang", "student_count", "migrated")
        self.dest_courses_tree = ttk.Treeview(
            dest_tree_box, columns=dc_cols, show="headings", height=6, selectmode="browse"
        )
        self.dest_courses_tree.heading("stt", text="#")
        self.dest_courses_tree.heading("course_id", text="Mã Khóa (PM Cũ)")
        self.dest_courses_tree.heading("course_name", text="Tên Khóa")
        self.dest_courses_tree.heading("hang", text="Hạng")
        self.dest_courses_tree.heading("student_count", text="Số HV")
        self.dest_courses_tree.heading("migrated", text="Nguồn Chuyển")

        self.dest_courses_tree.column("stt", width=36, stretch=False, anchor="center")
        self.dest_courses_tree.column("course_id", width=130, stretch=False, anchor="w")
        self.dest_courses_tree.column("course_name", width=120, stretch=True, anchor="w")
        self.dest_courses_tree.column("hang", width=55, stretch=False, anchor="center")
        self.dest_courses_tree.column("student_count", width=60, stretch=False, anchor="center")
        self.dest_courses_tree.column("migrated", width=150, stretch=True, anchor="w")
        self.dest_courses_tree.tag_configure("MIGRATED", background="#ecfdf5", foreground="#065f46")

        dc_y = ttk.Scrollbar(dest_tree_box, orient="vertical", command=self.dest_courses_tree.yview)
        dc_x = ttk.Scrollbar(dest_tree_box, orient="horizontal", command=self.dest_courses_tree.xview)
        self.dest_courses_tree.configure(yscrollcommand=dc_y.set, xscrollcommand=dc_x.set)
        self.dest_courses_tree.grid(row=0, column=0, sticky="nsew")
        dc_y.grid(row=0, column=1, sticky="ns")
        dc_x.grid(row=1, column=0, sticky="ew")
        dest_tree_box.rowconfigure(0, weight=1)
        dest_tree_box.columnconfigure(0, weight=1)
        self.dest_courses_tree.bind("<<TreeviewSelect>>", self.on_select_dest_course_from_list)
        self.dest_courses_tree.bind("<Double-1>", lambda _e: self.on_smart_open_course_images(is_source=False))
        self._register_tree_auto_fit(self.dest_courses_tree, flex_cols=("course_name", "migrated"))

        # --- NỬA DƯỚI: GHÉP CẶP KHÓA HỌC & NHẬT KÝ LOGS ---
        bottom_frame = ttk.Frame(v_paned)
        v_paned.add(bottom_frame, weight=4)

        bottom_split = tk.Frame(bottom_frame, bg="#f1f5f9")
        bottom_split.pack(fill="both", expand=True)
        bottom_split.columnconfigure(0, weight=6)
        bottom_split.columnconfigure(1, weight=4)
        bottom_split.rowconfigure(0, weight=1)

        map_card = ttk.LabelFrame(
            bottom_split,
            text=" 🔗 Ghép Cặp Khóa & Chuyển Dữ Liệu ",
            padding=8,
        )
        map_card.grid(row=0, column=0, sticky="nsew", padx=(0, 4))

        action_row = tk.Frame(map_card, bg="#ffffff")
        action_row.pack(side="bottom", fill="x", pady=(6, 0))

        self.btn_run_migrate = ttk.Button(
            action_row,
            text="🚀 CHUYỂN DỮ LIỆU & COPY ẢNH SANG PM CŨ",
            style="Primary.TButton",
            command=self.on_run_migration,
        )
        self.btn_run_migrate.pack(side="left", fill="x", expand=True, padx=(0, 4), ipady=3)

        ttk.Button(
            action_row,
            text="🖼 XEM & ĐỐI CHIẾU ẢNH TRỰC TIẾP ➔",
            style="Warning.TButton",
            command=self.on_jump_to_image_tab_and_compare,
        ).pack(side="left", fill="x", expand=True, padx=(4, 0), ipady=3)

        self.pair_banner_lbl = tk.Label(
            map_card,
            text="",
            bg="#eef2ff",
            fg="#312e81",
            font=("Segoe UI", 9, "bold"),
            pady=4,
            relief="solid",
            bd=1,
        )
        self.pair_banner_lbl.pack(side="top", fill="x", pady=(0, 6))

        form_row = tk.Frame(map_card, bg="#ffffff")
        form_row.pack(side="top", fill="x", pady=(0, 4))

        ttk.Label(form_row, text="Khóa Nguồn (PM Mới):").grid(row=0, column=0, sticky="w", padx=2)
        ttk.Label(form_row, text="Khóa Đích (PM Cũ):").grid(row=0, column=1, sticky="w", padx=2)

        self.tab1_old_combo = ttk.Combobox(
            form_row, textvariable=self.old_course_var, width=22, font=("Segoe UI", 9, "bold")
        )
        self.tab1_old_combo.grid(row=1, column=0, sticky="ew", padx=(2, 4), pady=2)
        self.tab1_old_combo.bind(
            "<<ComboboxSelected>>",
            lambda _e: self.old_course_var.set(extract_course_code(self.old_course_var.get())),
        )

        self.tab1_new_combo = ttk.Combobox(
            form_row, textvariable=self.new_course_var, width=22, font=("Segoe UI", 9, "bold")
        )
        self.tab1_new_combo.grid(row=1, column=1, sticky="ew", padx=(4, 2), pady=2)
        self.tab1_new_combo.bind(
            "<<ComboboxSelected>>",
            lambda _e: self.new_course_var.set(extract_course_code(self.new_course_var.get())),
        )
        form_row.columnconfigure(0, weight=1)
        form_row.columnconfigure(1, weight=1)

        btn_bar = tk.Frame(map_card, bg="#ffffff")
        btn_bar.pack(side="top", fill="x", pady=(0, 4))

        ttk.Button(btn_bar, text="+ Thêm cặp", command=self.on_add_mapping).pack(side="left", padx=(0, 3))
        ttk.Button(btn_bar, text="✎ Cập nhật", command=self.on_update_mapping).pack(side="left", padx=3)
        ttk.Button(btn_bar, text="🗑 Xóa", command=self.on_remove_mapping).pack(side="left", padx=3)
        ttk.Button(
            btn_bar,
            text="💾 Lưu vào Lịch sử",
            style="Success.TButton",
            command=self.on_manual_save_current_pair_to_history,
        ).pack(side="right", padx=(3, 0))

        cols = ("stt", "old_course", "new_course", "img_status")
        self.map_tree = ttk.Treeview(map_card, columns=cols, show="headings", height=2, selectmode="browse")
        self.map_tree.heading("stt", text="#")
        self.map_tree.heading("old_course", text="Khóa Nguồn (PM Mới)")
        self.map_tree.heading("new_course", text="Khóa Đích (PM Cũ)")
        self.map_tree.heading("img_status", text="Nguồn Ảnh")

        self.map_tree.column("stt", width=36, stretch=False, anchor="center")
        self.map_tree.column("old_course", width=160, stretch=True, anchor="w")
        self.map_tree.column("new_course", width=160, stretch=True, anchor="w")
        self.map_tree.column("img_status", width=120, stretch=False, anchor="center")
        self.map_tree.pack(side="top", fill="both", expand=True)
        self.map_tree.bind("<<TreeviewSelect>>", self.on_select_mapping_row)
        self._register_tree_auto_fit(self.map_tree, flex_cols=("old_course", "new_course"))

        # Cột Phải dưới: Nhật ký Thực thi
        log_card = ttk.LabelFrame(bottom_split, text=" 📜 Nhật Ký Thực Thi ", padding=6)
        log_card.grid(row=0, column=1, sticky="nsew", padx=(4, 0))

        self.log_text = tk.Text(
            log_card,
            height=8,
            bg="#0f172a",
            fg="#e2e8f0",
            font=("Consolas", 9),
            wrap="word",
            padx=8,
            pady=6,
        )
        self.log_text.pack(fill="both", expand=True)
        self.append_log("Sẵn sàng. Nhấp đúp vào khóa học ở bảng trên để xem trực tiếp ảnh của học viên từ ổ đĩa máy chủ.")

    # ==================================================================
    # TAB 2: XEM & SO SÁNH 2 HÌNH ẢNH (PM MỚI ↔ PM CŨ)
    # ==================================================================
    def _build_tab_image_viewer(self):
        container = ttk.Frame(self.tab_image_viewer, padding=6)
        container.pack(fill="both", expand=True)

        # 1. Thanh điều khiển gọn gàng, tối giản
        top_card = tk.Frame(container, bg="#ffffff", padx=10, pady=8, highlightthickness=1, highlightbackground="#cbd5e1")
        top_card.pack(fill="x", pady=(0, 6))

        # Hàng 1: Tìm kiếm khóa nhanh + Chọn cặp khóa (PM Mới ↔ PM Cũ) + Nút So Sánh + Nút Đồng Bộ
        row1 = tk.Frame(top_card, bg="#ffffff")
        row1.pack(fill="x", pady=(0, 6))

        ttk.Button(
            row1,
            text="🖼 Xem Lưới Cả Khóa",
            command=self.on_open_gallery_modal,
        ).pack(side="right", padx=(4, 0))

        self.btn_sync_imgs = ttk.Button(
            row1,
            text="⚡ Đồng Bộ Ảnh Thiếu/Khác",
            style="Success.TButton",
            command=self.on_sync_missing_images,
        )
        self.btn_sync_imgs.pack(side="right", padx=4)

        # Ô tìm kiếm khóa trực tiếp trên Tab 2
        course_search_box = tk.Frame(
            row1, bg="#f1f5f9", padx=6, pady=2, highlightthickness=1, highlightbackground="#cbd5e1"
        )
        course_search_box.pack(side="left", padx=(0, 10))
        tk.Label(
            course_search_box,
            text="🔎 Tìm khóa:",
            bg="#f1f5f9",
            fg="#0f172a",
            font=("Segoe UI", 9, "bold"),
        ).pack(side="left")
        self.img_tab_course_search_entry = ttk.Entry(
            course_search_box,
            textvariable=self.img_tab_course_search_var,
            width=15,
            font=("Segoe UI", 9),
        )
        self.img_tab_course_search_entry.pack(side="left", padx=4)
        self.img_tab_course_search_entry.bind("<KeyRelease>", self._on_img_tab_course_search_changed)
        self.img_tab_course_search_entry.bind("<Return>", lambda _e: self.on_compare_images())
        self.img_tab_course_match_lbl = tk.Label(
            course_search_box,
            text="",
            bg="#f1f5f9",
            fg="#475569",
            font=("Segoe UI", 8, "bold"),
        )
        self.img_tab_course_match_lbl.pack(side="left", padx=(0, 2))
        tk.Button(
            course_search_box,
            text="✕",
            command=self._clear_img_tab_course_search,
            bg="#e2e8f0",
            fg="#334155",
            font=("Segoe UI", 8, "bold"),
            relief="flat",
            padx=4,
            cursor="hand2",
        ).pack(side="left")

        tk.Label(row1, text="🟦 Khóa PM Mới:", bg="#ffffff", fg="#1d4ed8", font=("Segoe UI", 10, "bold")).pack(side="left")
        self.img_tab_old_combo = ttk.Combobox(
            row1, textvariable=self.old_course_var, width=21, font=("Segoe UI", 10, "bold")
        )
        self.img_tab_old_combo.pack(side="left", padx=(4, 10))
        self.img_tab_old_combo.bind(
            "<<ComboboxSelected>>",
            self._on_img_tab_old_combo_selected,
        )
        self.img_tab_old_combo.bind(
            "<KeyRelease>",
            lambda e: self._on_combo_live_filter(e, is_source=True),
        )

        tk.Label(row1, text="🟩 Khóa PM Cũ:", bg="#ffffff", fg="#047857", font=("Segoe UI", 10, "bold")).pack(side="left")
        self.img_tab_new_combo = ttk.Combobox(
            row1, textvariable=self.new_course_var, width=21, font=("Segoe UI", 10, "bold")
        )
        self.img_tab_new_combo.pack(side="left", padx=(4, 10))
        self.img_tab_new_combo.bind(
            "<<ComboboxSelected>>",
            self._on_img_tab_new_combo_selected,
        )
        self.img_tab_new_combo.bind(
            "<KeyRelease>",
            lambda e: self._on_combo_live_filter(e, is_source=False),
        )

        self.btn_compare_imgs = ttk.Button(
            row1,
            text="🔍 SO SÁNH 2 KHÓA",
            style="Warning.TButton",
            command=self.on_compare_images,
        )
        self.btn_compare_imgs.pack(side="left", padx=4, ipady=2)

        # Hàng 2: Bộ lọc trạng thái nhanh + Ô tìm kiếm
        row2 = tk.Frame(top_card, bg="#f8fafc", padx=8, pady=5, highlightthickness=1, highlightbackground="#e2e8f0")
        row2.pack(fill="x")

        tk.Button(
            row2,
            text="✕ Xóa lọc",
            command=self._reset_filters,
            bg="#e2e8f0",
            fg="#334155",
            font=("Segoe UI", 8, "bold"),
            relief="flat",
            padx=8,
            cursor="hand2",
        ).pack(side="right", padx=(2, 0))
        ttk.Entry(row2, textvariable=self.search_var, width=22, font=("Segoe UI", 9)).pack(side="right", padx=4)
        self.search_var.trace_add("write", lambda *_: self._apply_student_filter())
        tk.Label(row2, text="🔍 Tìm tên / CCCD / Mã ĐK:", bg="#f8fafc", fg="#334155", font=("Segoe UI", 9, "bold")).pack(
            side="right"
        )

        self.preview_title_lbl = tk.Label(
            row2,
            text="Chưa chọn khóa",
            bg="#f8fafc",
            fg="#1e293b",
            font=("Segoe UI", 9, "bold"),
        )
        self.preview_title_lbl.pack(side="left", padx=(0, 8))

        pill_Configs = [
            ("ALL", "📋 Tất cả: 0", "#e2e8f0", "#0f172a"),
            ("MATCH", "✅ Giống nhau: 0", "#d1fae5", "#065f46"),
            ("MISMATCH", "⚠️ Khác ảnh: 0", "#fef3c7", "#92400e"),
            ("MISSING_DEST", "❌ Thiếu ảnh PM Cũ: 0", "#ffe4e6", "#be123c"),
            ("NOT_MIGRATED", "🆕 Chưa có HV ở PM Cũ: 0", "#f1f5f9", "#475569"),
        ]
        self._filter_pill_btns = {}
        for f_code, init_txt, bg_c, fg_c in pill_Configs:
            btn = tk.Button(
                row2,
                text=init_txt,
                bg=bg_c,
                fg=fg_c,
                activebackground=bg_c,
                activeforeground=fg_c,
                font=("Segoe UI", 9, "bold"),
                relief="flat",
                padx=8,
                pady=2,
                cursor="hand2",
                command=lambda code=f_code: self._on_click_filter_pill(code),
            )
            btn.pack(side="left", padx=2)
            self._filter_pill_btns[f_code] = btn

        self.kpi_total_lbl = self._filter_pill_btns["ALL"]
        self.kpi_match_lbl = self._filter_pill_btns["MATCH"]
        self.kpi_mismatch_lbl = self._filter_pill_btns["MISMATCH"]
        self.kpi_missing_dest_lbl = self._filter_pill_btns["MISSING_DEST"]
        self.kpi_missing_both_lbl = self._filter_pill_btns["NOT_MIGRATED"]
        self._highlight_active_filter_pill()

        # 2. Chia đôi ngang: Trái (Bảng Học Viên rõ Mã ĐK + CCCD) ↔ Phải (2 Khung Ảnh Song Song)
        main_split = ttk.PanedWindow(container, orient="horizontal")
        main_split.pack(fill="both", expand=True)

        # --- NỬA TRÁI (45%): BẢNG DANH SÁCH HỌC VIÊN ---
        left_list_card = tk.Frame(
            main_split,
            bg="#ffffff",
            padx=8,
            pady=8,
            highlightthickness=1,
            highlightbackground="#cbd5e1",
        )
        main_split.add(left_list_card, weight=45)

        left_hdr = tk.Frame(left_list_card, bg="#ffffff")
        left_hdr.pack(fill="x", pady=(0, 6))
        tk.Label(
            left_hdr,
            text="📋 DANH SÁCH HỌC VIÊN ĐỐI CHIẾU (Đúng cùng CCCD)",
            bg="#ffffff",
            fg="#0f172a",
            font=("Segoe UI", 10, "bold"),
        ).pack(side="left")

        tree_container = tk.Frame(left_list_card, bg="#ffffff")
        tree_container.pack(fill="both", expand=True)

        st_cols = ("stt", "hoten", "cccd", "src_madk", "dest_madk", "compare_status")
        self.student_tree = ttk.Treeview(tree_container, columns=st_cols, show="headings", selectmode="browse")
        self.student_tree.heading("stt", text="#")
        self.student_tree.heading("hoten", text="Họ và tên")
        self.student_tree.heading("cccd", text="Số CCCD")
        self.student_tree.heading("src_madk", text="Mã ĐK (PM Mới)")
        self.student_tree.heading("dest_madk", text="Mã ĐK (PM Cũ)")
        self.student_tree.heading("compare_status", text="Kết quả so sánh")

        self.student_tree.column("stt", width=34, stretch=False, anchor="center")
        self.student_tree.column("hoten", width=155, stretch=True, anchor="w")
        self.student_tree.column("cccd", width=100, stretch=False, anchor="center")
        self.student_tree.column("src_madk", width=130, stretch=False, anchor="center")
        self.student_tree.column("dest_madk", width=130, stretch=False, anchor="center")
        self.student_tree.column("compare_status", width=150, stretch=True, anchor="w")

        self.student_tree.tag_configure("MATCH", background="#ecfdf5", foreground="#065f46")
        self.student_tree.tag_configure("MISMATCH", background="#fef3c7", foreground="#92400e")
        self.student_tree.tag_configure("MISSING_DEST", background="#fff1f2", foreground="#be123c")
        self.student_tree.tag_configure("MISSING_BOTH", background="#f8fafc", foreground="#64748b")
        self.student_tree.tag_configure("NOT_MIGRATED", background="#f1f5f9", foreground="#475569")

        y_scroll = ttk.Scrollbar(tree_container, orient="vertical", command=self.student_tree.yview)
        x_scroll = ttk.Scrollbar(tree_container, orient="horizontal", command=self.student_tree.xview)
        self.student_tree.configure(yscrollcommand=y_scroll.set, xscrollcommand=x_scroll.set)

        self.student_tree.grid(row=0, column=0, sticky="nsew")
        y_scroll.grid(row=0, column=1, sticky="ns")
        x_scroll.grid(row=1, column=0, sticky="ew")
        tree_container.rowconfigure(0, weight=1)
        tree_container.columnconfigure(0, weight=1)

        self.student_tree.bind("<<TreeviewSelect>>", self.on_select_student_row)
        self.student_tree.bind("<Double-1>", lambda _e: self.on_open_zoom_modal())
        self._register_tree_auto_fit(self.student_tree, flex_cols=("hoten", "compare_status"))

        # --- NỬA PHẢI (55%): KHUNG SO SÁNH 2 ẢNH SONG SONG (PM MỚI ↔ PM CŨ) ---
        right_viewer_card = tk.Frame(
            main_split,
            bg="#ffffff",
            padx=10,
            pady=8,
            highlightthickness=1,
            highlightbackground="#cbd5e1",
        )
        main_split.add(right_viewer_card, weight=55)

        # A. Thanh tiêu đề học viên + Nút Trước / Tiếp / Phóng to
        student_top_bar = tk.Frame(right_viewer_card, bg="#0f172a", padx=10, pady=6)
        student_top_bar.pack(side="top", fill="x", pady=(0, 6))

        nav_btns = tk.Frame(student_top_bar, bg="#0f172a")
        nav_btns.pack(side="right")
        tk.Button(
            nav_btns,
            text="◀ Trước",
            command=lambda: self.on_step_student(-1),
            bg="#334155",
            fg="#ffffff",
            activebackground="#475569",
            activeforeground="#ffffff",
            font=("Segoe UI", 9, "bold"),
            relief="flat",
            padx=10,
            pady=2,
            cursor="hand2",
        ).pack(side="left", padx=2)
        tk.Button(
            nav_btns,
            text="Tiếp ▶",
            command=lambda: self.on_step_student(1),
            bg="#334155",
            fg="#ffffff",
            activebackground="#475569",
            activeforeground="#ffffff",
            font=("Segoe UI", 9, "bold"),
            relief="flat",
            padx=10,
            pady=2,
            cursor="hand2",
        ).pack(side="left", padx=2)
        tk.Button(
            nav_btns,
            text="🔍 Phóng to & Soi chi tiết",
            command=self.on_open_zoom_modal,
            bg="#4f46e5",
            fg="#ffffff",
            activebackground="#4338ca",
            activeforeground="#ffffff",
            font=("Segoe UI", 9, "bold"),
            relief="flat",
            padx=10,
            pady=2,
            cursor="hand2",
        ).pack(side="left", padx=(6, 0))

        self.student_name_banner = tk.Label(
            student_top_bar,
            text="Chọn 1 học viên ở bảng bên trái để xem 2 hình ảnh",
            bg="#0f172a",
            fg="#ffffff",
            font=("Segoe UI", 10, "bold"),
            anchor="w",
        )
        self.student_name_banner.pack(side="left", fill="x", expand=True)

        # B. Banner Kết Luận So Sánh 2 Ảnh
        self.match_verdict_lbl = tk.Label(
            right_viewer_card,
            text="KẾT QUẢ SO SÁNH: Chưa chọn học viên",
            bg="#f1f5f9",
            fg="#1e293b",
            font=("Segoe UI", 11, "bold"),
            pady=6,
            padx=10,
            highlightthickness=1,
            highlightbackground="#cbd5e1",
        )
        self.match_verdict_lbl.pack(side="top", fill="x", pady=(0, 8))

        # C. Thanh thao tác nhanh dưới cùng
        bottom_act = tk.Frame(right_viewer_card, bg="#ffffff")
        bottom_act.pack(side="bottom", fill="x", pady=(8, 0))

        ttk.Button(
            bottom_act,
            text="📥 Copy Ảnh PM Mới ➔ PM Cũ (Học viên này)",
            style="Success.TButton",
            command=self.on_copy_single_student_image,
        ).pack(side="left", fill="x", expand=True, padx=(0, 4), ipady=2)

        ttk.Button(
            bottom_act,
            text="📂 Mở file Mới",
            command=lambda: self.on_open_specific_folder(is_source=True),
        ).pack(side="left", padx=2)

        ttk.Button(
            bottom_act,
            text="📂 Mở file Cũ",
            command=lambda: self.on_open_specific_folder(is_source=False),
        ).pack(side="left", padx=2)

        # D. Khu vực 2 Khung Ảnh Chân Dung Song Song (PM Mới bên trái | PM Cũ bên phải)
        self.photos_grid = tk.Frame(right_viewer_card, bg="#ffffff")
        self.photos_grid.pack(side="top", fill="both", expand=True)
        self.photos_grid.rowconfigure(0, weight=1)
        self.photos_grid.bind("<Configure>", self._on_photos_grid_resize)

        # Khung 1: Ảnh PM Mới (Nguồn)
        self.src_card = tk.Frame(
            self.photos_grid,
            bg="#f8fafc",
            padx=10,
            pady=8,
            highlightthickness=2,
            highlightbackground="#93c5fd",
        )
        self.src_card_hdr = tk.Label(
            self.src_card,
            text="🟦 1. ẢNH PHẦN MỀM MỚI (Nguồn)",
            bg="#dbeafe",
            fg="#1e40af",
            font=("Segoe UI", 10, "bold"),
            pady=5,
        )
        self.src_card_hdr.pack(side="top", fill="x", pady=(0, 4))

        self.src_id_lbl = tk.Label(
            self.src_card,
            text="Họ tên: -\nCCCD: -   |   Mã ĐK Mới: -",
            bg="#eff6ff",
            fg="#1e3a8a",
            font=("Segoe UI", 9, "bold"),
            justify="left",
            anchor="w",
            padx=8,
            pady=4,
        )
        self.src_id_lbl.pack(side="top", fill="x", pady=(0, 6))

        self.src_meta_lbl = tk.Label(
            self.src_card,
            text="Trạng thái: -",
            bg="#f8fafc",
            fg="#334155",
            font=("Segoe UI", 9, "bold"),
            justify="center",
        )
        self.src_meta_lbl.pack(side="bottom", pady=(6, 0))

        self.src_canvas_holder = tk.Frame(self.src_card, bg="#f1f5f9", highlightthickness=1, highlightbackground="#cbd5e1")
        self.src_canvas_holder.pack(side="top", expand=True)

        self.photo_src_lbl = tk.Label(
            self.src_canvas_holder,
            text="Chưa có ảnh PM Mới\n(Nhấp đúp để phóng to)",
            bg="#f1f5f9",
            fg="#64748b",
            font=("Segoe UI", 9, "bold"),
            width=26,
            height=13,
            cursor="hand2",
        )
        self.photo_src_lbl.pack(padx=2, pady=2)
        self.photo_src_lbl.bind("<Double-Button-1>", lambda _e: self.on_open_zoom_modal())

        # Khung 2: Ảnh PM Cũ (Đích - CSĐT)
        self.dest_card = tk.Frame(
            self.photos_grid,
            bg="#f8fafc",
            padx=10,
            pady=8,
            highlightthickness=2,
            highlightbackground="#6ee7b7",
        )
        self.dest_card_hdr = tk.Label(
            self.dest_card,
            text="🟩 2. ẢNH PHẦN MỀM CŨ (Đích - CSĐT)",
            bg="#d1fae5",
            fg="#065f46",
            font=("Segoe UI", 10, "bold"),
            pady=5,
        )
        self.dest_card_hdr.pack(side="top", fill="x", pady=(0, 4))

        self.dest_id_lbl = tk.Label(
            self.dest_card,
            text="Họ tên: -\nCCCD: -   |   Mã ĐK Cũ: -",
            bg="#ecfdf5",
            fg="#065f46",
            font=("Segoe UI", 9, "bold"),
            justify="left",
            anchor="w",
            padx=8,
            pady=4,
        )
        self.dest_id_lbl.pack(side="top", fill="x", pady=(0, 6))

        self.dest_meta_lbl = tk.Label(
            self.dest_card,
            text="Trạng thái: -",
            bg="#f8fafc",
            fg="#334155",
            font=("Segoe UI", 9, "bold"),
            justify="center",
        )
        self.dest_meta_lbl.pack(side="bottom", pady=(6, 0))

        self.dest_canvas_holder = tk.Frame(self.dest_card, bg="#f1f5f9", highlightthickness=1, highlightbackground="#cbd5e1")
        self.dest_canvas_holder.pack(side="top", expand=True)

        self.photo_dest_lbl = tk.Label(
            self.dest_canvas_holder,
            text="Chưa có ảnh PM Cũ\n(Nhấp đúp để phóng to)",
            bg="#f1f5f9",
            fg="#64748b",
            font=("Segoe UI", 9, "bold"),
            width=26,
            height=13,
            cursor="hand2",
        )
        self.photo_dest_lbl.pack(padx=2, pady=2)
        self.photo_dest_lbl.bind("<Double-Button-1>", lambda _e: self.on_open_zoom_modal())

        # Khung ẩn giữ tương thích
        self.diff_card = tk.Frame(self.photos_grid, bg="#f8fafc")
        self.diff_card_hdr = tk.Label(self.diff_card)
        self.diff_meta_lbl = tk.Label(self.diff_card)
        self.photo_diff_lbl = tk.Label(self.diff_card)

        # E. BẢNG ĐỐI CHIẾU THÔNG TIN HỌC VIÊN GIỮA PM MỚI ↔ PM CŨ
        info_compare_card = tk.LabelFrame(
            right_viewer_card,
            text=" 👤 THÔNG TIN HỌC VIÊN ĐỐI CHIẾU (🟦 PM MỚI ↔ 🟩 PM CŨ) ",
            bg="#ffffff",
            fg="#0f172a",
            font=("Segoe UI", 9, "bold"),
            padx=6,
            pady=4,
        )
        info_compare_card.pack(side="top", fill="x", pady=(6, 0))

        info_tree_box = tk.Frame(info_compare_card, bg="#ffffff")
        info_tree_box.pack(fill="x", expand=True)

        ic_cols = ("field", "src_val", "dest_val", "match_status")
        self.student_info_compare_tree = ttk.Treeview(
            info_tree_box, columns=ic_cols, show="headings", height=5, selectmode="none"
        )
        self.student_info_compare_tree.heading("field", text="Trường thông tin")
        self.student_info_compare_tree.heading("src_val", text="🟦 Phần mềm Mới (Nguồn)")
        self.student_info_compare_tree.heading("dest_val", text="🟩 Phần mềm Cũ (Đích - CSĐT)")
        self.student_info_compare_tree.heading("match_status", text="Đối chiếu")

        self.student_info_compare_tree.column("field", width=155, stretch=False, anchor="w")
        self.student_info_compare_tree.column("src_val", width=210, stretch=True, anchor="w")
        self.student_info_compare_tree.column("dest_val", width=210, stretch=True, anchor="w")
        self.student_info_compare_tree.column("match_status", width=95, stretch=False, anchor="center")

        self.student_info_compare_tree.tag_configure("SAME", background="#ecfdf5", foreground="#065f46")
        self.student_info_compare_tree.tag_configure("DIFF", background="#fef3c7", foreground="#92400e")
        self.student_info_compare_tree.tag_configure("INFO", background="#f8fafc", foreground="#1e293b")
        self.student_info_compare_tree.tag_configure("MISSING", background="#fff1f2", foreground="#be123c")

        ic_y = ttk.Scrollbar(info_tree_box, orient="vertical", command=self.student_info_compare_tree.yview)
        self.student_info_compare_tree.configure(yscrollcommand=ic_y.set)
        self.student_info_compare_tree.pack(side="left", fill="x", expand=True)
        ic_y.pack(side="right", fill="y")
        self._register_tree_auto_fit(self.student_info_compare_tree, flex_cols=("src_val", "dest_val"))

        self._update_viewer_card_layout()

    def _format_course_combo_item(self, c: Dict[str, Any]) -> str:
        return f"{c['course_id']} ({c['student_count']} HV{(' - ' + c['hang']) if c.get('hang') else ''})"

    def _clear_img_tab_course_search(self):
        self.img_tab_course_search_var.set("")
        self._on_img_tab_course_search_changed()

    def _on_img_tab_course_search_changed(self, _event=None):
        q = self.img_tab_course_search_var.get().strip().lower()
        src_filtered = [
            c
            for c in self.source_courses_data
            if not q
            or q in c["course_id"].lower()
            or q in c.get("course_name", "").lower()
            or q in c.get("hang", "").lower()
        ]
        dest_filtered = [
            c
            for c in self.dest_courses_data
            if not q
            or q in c["course_id"].lower()
            or q in c.get("course_name", "").lower()
            or q in c.get("hang", "").lower()
        ]

        self.img_tab_old_combo["values"] = [self._format_course_combo_item(c) for c in src_filtered]
        self.img_tab_new_combo["values"] = [self._format_course_combo_item(c) for c in dest_filtered]

        if q:
            self.img_tab_course_match_lbl.configure(
                text=f"({len(src_filtered)} Mới • {len(dest_filtered)} Cũ)",
                fg="#1d4ed8" if (src_filtered or dest_filtered) else "#be123c",
            )
            # Tự động chọn khóa khớp đầu tiên để người dùng chỉ cần gõ mã khóa + Enter là so sánh ngay
            dest_ids = {c["course_id"] for c in self.dest_courses_data}
            src_ids = {c["course_id"] for c in self.source_courses_data}
            if src_filtered:
                top_src = src_filtered[0]
                self.old_course_var.set(top_src["course_id"])
                if top_src.get("paired_course") in dest_ids:
                    self.new_course_var.set(str(top_src["paired_course"]))
                elif dest_filtered:
                    self.new_course_var.set(dest_filtered[0]["course_id"])
            elif dest_filtered:
                top_dest = dest_filtered[0]
                self.new_course_var.set(top_dest["course_id"])
                if top_dest.get("paired_course") in src_ids:
                    self.old_course_var.set(str(top_dest["paired_course"]))
        else:
            self.img_tab_course_match_lbl.configure(text="")

    def _on_combo_live_filter(self, event, is_source: bool):
        if event.keysym in ("Up", "Down", "Left", "Right", "Return", "Escape", "Tab"):
            return
        combo = self.img_tab_old_combo if is_source else self.img_tab_new_combo
        typed = extract_course_code(combo.get()).lower()
        dataset = self.source_courses_data if is_source else self.dest_courses_data
        matches = [
            self._format_course_combo_item(c)
            for c in dataset
            if not typed
            or typed in c["course_id"].lower()
            or typed in c.get("course_name", "").lower()
            or typed in c.get("hang", "").lower()
        ]
        combo["values"] = matches

    def _on_img_tab_old_combo_selected(self, _event=None):
        code = extract_course_code(self.old_course_var.get())
        self.old_course_var.set(code)
        dest_ids = {c["course_id"] for c in self.dest_courses_data}
        for c in self.source_courses_data:
            if c.get("course_id") == code and c.get("paired_course") in dest_ids:
                self.new_course_var.set(str(c["paired_course"]))
                break

    def _on_img_tab_new_combo_selected(self, _event=None):
        code = extract_course_code(self.new_course_var.get())
        self.new_course_var.set(code)
        src_ids = {c["course_id"] for c in self.source_courses_data}
        for c in self.dest_courses_data:
            if c.get("course_id") == code and c.get("paired_course") in src_ids:
                self.old_course_var.set(str(c["paired_course"]))
                break

    def _highlight_active_filter_pill(self):
        cur = self.status_filter_var.get()
        for code, btn in self._filter_pill_btns.items():
            if code == cur:
                btn.configure(relief="solid", bd=2)
            else:
                btn.configure(relief="flat", bd=0)

    def _on_click_filter_pill(self, filter_code: str):
        self.status_filter_var.set(filter_code)
        self._highlight_active_filter_pill()
        self._apply_student_filter()

    def on_set_compare_visual_mode(self, mode_key: str):
        self.compare_visual_mode_var.set("side_by_side")
        self._update_viewer_card_layout()
        self._rerender_current_portraits()

    def _update_viewer_card_layout(self):
        """
        Luôn hiển thị song song 2 khung lớn, rõ ràng:
        - Cột trái: 1. Ảnh PM Mới (Nguồn)
        - Cột phải: 2. Ảnh PM Cũ (Đích - CSĐT)
        """
        old_c = extract_course_code(self.old_course_var.get()) or self.preview_source_course_id
        new_c = extract_course_code(self.new_course_var.get()) or self.preview_course_id

        self.photos_grid.columnconfigure(0, weight=1, uniform="photo_cols_2")
        self.photos_grid.columnconfigure(1, weight=1, uniform="photo_cols_2")
        self.src_card.grid(row=0, column=0, sticky="nsew", padx=(0, 6))
        self.dest_card.grid(row=0, column=1, sticky="nsew", padx=(6, 0))
        self.src_card_hdr.configure(text=f"🟦 1. ẢNH PHẦN MỀM MỚI ({old_c or 'Nguồn'})")
        self.dest_card_hdr.configure(text=f"🟩 2. ẢNH PHẦN MỀM CŨ ({new_c or 'Đích - CSĐT'})")

    # ==================================================================
    # TAB 3: QUẢN LÝ & XÉT TỐT NGHIỆP GPLX (TÍCH HỢP TỪ QuanLyTotNghiep_GPLX)
    # ==================================================================
    def _build_tab_utilities(self):
        self.grad_panel = GraduationUpdaterPanel(self.tab_utilities, app_ref=self)
        self.grad_panel.pack(fill="both", expand=True)

        # Đặt các công cụ Đổi Mã ĐK & Đổi Trạng Thái Hồ Sơ vào Tab con thứ 4 của GraduationUpdaterPanel
        container = ttk.Frame(self.grad_panel.tab_extra_tools, padding=10)
        container.pack(fill="both", expand=True)

        top_bar = ttk.LabelFrame(container, text=" 🎯 Chọn Khóa Đích (PM Cũ - gplx_csdt) ", padding=10)
        top_bar.pack(fill="x", pady=(0, 10))

        ttk.Label(top_bar, text="Mã Khóa Đích:", font=("Segoe UI", 9, "bold")).pack(side="left", padx=(0, 6))
        self.util_course_combo = ttk.Combobox(
            top_bar, textvariable=self.util_course_var, width=30, font=("Segoe UI", 9, "bold")
        )
        self.util_course_combo.pack(side="left", padx=(0, 8))
        self.util_course_combo.bind(
            "<<ComboboxSelected>>",
            lambda _e: self.util_course_var.set(extract_course_code(self.util_course_var.get())),
        )

        ttk.Button(
            top_bar,
            text="🔄 Làm mới trạng thái",
            command=self.on_refresh_course_states,
        ).pack(side="left")

        cards_row = ttk.Frame(container)
        cards_row.pack(fill="both", expand=True)
        cards_row.columnconfigure(0, weight=1, uniform="util_cols")
        cards_row.columnconfigure(1, weight=1, uniform="util_cols")
        cards_row.columnconfigure(2, weight=1, uniform="util_cols")

        # Card 1: Đổi Mã ĐK
        c1 = ttk.LabelFrame(cards_row, text=" 1. Đổi Mã Đăng Ký (MaDK) & Tên Ảnh ", padding=12)
        c1.grid(row=0, column=0, sticky="nsew", padx=(0, 6))
        ttk.Label(
            c1,
            text=(
                "Chuẩn hóa Mã ĐK & Đường dẫn/Tên ảnh theo khóa đích:\n\n"
                "• Quy tắc: [Tiền tố] + [3 ký tự cuối Mã Khóa] + [3 số cuối MaDK]\n"
                "• VD: 79106-20261013-000001 ➔ 79106-20261013-064001\n"
                "• Tự động đổi DuongDanAnh & tên file ảnh .jp2 theo MaDK mới\n"
                "• Cập nhật đồng bộ CSDL & lưu vào Tab 4 (Lịch sử)"
            ),
            justify="left",
        ).pack(anchor="w", pady=(0, 12))
        ttk.Button(
            c1,
            text="⚡ Thực hiện đổi Mã ĐK",
            style="Primary.TButton",
            command=self.on_change_madk,
        ).pack(fill="x", pady=4, ipady=3)

        # Card 2: Cập nhật từ Excel
        c2 = ttk.LabelFrame(cards_row, text=" 2. Cập Nhật Tốt Nghiệp Nhanh (Excel) ", padding=12)
        c2.grid(row=0, column=1, sticky="nsew", padx=6)
        ttk.Label(
            c2,
            text=(
                "Nhập thông tin Tốt nghiệp từ file Excel (.xlsx):\n\n"
                "• Tự động nhận diện cột:\n"
                "  - Mã đăng ký / Số chứng minh\n"
                "  - Số sổ CNTN, Số QĐ, Số CNTN\n"
                "  - Ngày vào Sổ CNTN, Ngày QĐ\n"
                "• Chuyển trạng thái sang TT_XuLy = '13'"
            ),
            justify="left",
        ).pack(anchor="w", pady=(0, 12))
        ttk.Button(
            c2,
            text="📥 Chọn File Excel & Cập nhật",
            style="Success.TButton",
            command=self.on_update_from_excel,
        ).pack(fill="x", pady=4, ipady=3)

        # Card 3: Đổi trạng thái
        c3 = ttk.LabelFrame(cards_row, text=" 3. Đổi Trạng Thái Hồ Sơ ", padding=12)
        c3.grid(row=0, column=2, sticky="nsew", padx=(6, 0))

        ttk.Label(c3, text="Trạng thái (TT_XuLy) hiện tại:", font=("Segoe UI", 9, "bold")).pack(
            anchor="w", pady=(0, 4)
        )
        self.state_tree = ttk.Treeview(c3, columns=("state", "desc", "count"), show="headings", height=5)
        self.state_tree.heading("state", text="Mã")
        self.state_tree.heading("desc", text="Ý nghĩa")
        self.state_tree.heading("count", text="Số HV")
        self.state_tree.column("state", width=50, stretch=False, anchor="center")
        self.state_tree.column("desc", width=140, stretch=True, anchor="w")
        self.state_tree.column("count", width=65, stretch=False, anchor="center")
        self.state_tree.pack(fill="x", pady=(0, 8))
        self._register_tree_auto_fit(self.state_tree, flex_cols=("desc",))

        state_form = tk.Frame(c3, bg="#ffffff")
        state_form.pack(fill="x", pady=2)

        state_values = list(STATE_LABELS.keys())

        ttk.Label(state_form, text="Từ TT:").grid(row=0, column=0, sticky="w", pady=2)
        ttk.Combobox(state_form, textvariable=self.from_state_var, values=state_values, width=10).grid(
            row=0, column=1, sticky="w", padx=6, pady=2
        )

        ttk.Label(state_form, text="Sang TT:").grid(row=1, column=0, sticky="w", pady=2)
        ttk.Combobox(state_form, textvariable=self.to_state_var, values=state_values, width=10).grid(
            row=1, column=1, sticky="w", padx=6, pady=2
        )

        ttk.Button(
            c3,
            text="🔄 Đổi Trạng Thái Hàng Loạt",
            style="Primary.TButton",
            command=self.on_update_state,
        ).pack(fill="x", pady=(8, 0), ipady=3)

    # ==================================================================
    # TAB 4: LỊCH SỬ ĐÃ CHUYỂN
    # ==================================================================
    def _build_tab_saved_history(self):
        v_paned = ttk.PanedWindow(self.tab_saved_history, orient="vertical")
        v_paned.pack(fill="both", expand=True, pady=4, padx=4)

        top_card = ttk.LabelFrame(
            v_paned,
            text=" 💾 Danh Sách Khóa Đã Chuyển ",
            padding=8,
        )
        v_paned.add(top_card, weight=2)

        toolbar = tk.Frame(top_card, bg="#ffffff")
        toolbar.pack(fill="x", pady=(0, 6))

        ttk.Button(
            toolbar,
            text="🗑 Xóa bản ghi",
            command=self.on_delete_history_record,
        ).pack(side="right", padx=(4, 0))

        ttk.Button(
            toolbar,
            text="📂 Mở thư mục lưu",
            command=self.on_open_history_folder,
        ).pack(side="right", padx=4)

        ttk.Button(
            toolbar,
            text="🔄 Làm mới",
            command=self._refresh_history_tab,
        ).pack(side="left", padx=(0, 4))

        ttk.Button(
            toolbar,
            text="💾 Lưu cặp khóa đang chọn",
            style="Success.TButton",
            command=self.on_manual_save_current_pair_to_history,
        ).pack(side="left", padx=4)

        ttk.Button(
            toolbar,
            text="🖼 Đối chiếu ảnh trực tiếp",
            style="Warning.TButton",
            command=self.on_jump_from_history_to_images,
        ).pack(side="left", padx=4)

        ttk.Button(
            toolbar,
            text="📊 Xuất Excel (.xlsx)",
            style="Primary.TButton",
            command=self.on_export_history_excel,
        ).pack(side="left", padx=4)

        hist_tree_box = tk.Frame(top_card, bg="#ffffff")
        hist_tree_box.pack(fill="both", expand=True)

        h_cols = (
            "stt",
            "migrated_at",
            "mode",
            "old_course",
            "new_course",
            "total_students",
            "stats_summary",
            "madk_status",
        )
        self.history_tree = ttk.Treeview(
            hist_tree_box, columns=h_cols, show="headings", height=5, selectmode="browse"
        )
        self.history_tree.heading("stt", text="#")
        self.history_tree.heading("migrated_at", text="Thời gian lưu")
        self.history_tree.heading("mode", text="Hệ")
        self.history_tree.heading("old_course", text="Khóa Nguồn (PM Mới)")
        self.history_tree.heading("new_course", text="Khóa Đích (PM Cũ)")
        self.history_tree.heading("total_students", text="Số HV")
        self.history_tree.heading("stats_summary", text="Kết quả chuyển")
        self.history_tree.heading("madk_status", text="Trạng thái Mã ĐK")

        self.history_tree.column("stt", width=36, stretch=False, anchor="center")
        self.history_tree.column("migrated_at", width=135, stretch=False, anchor="center")
        self.history_tree.column("mode", width=80, stretch=False, anchor="center")
        self.history_tree.column("old_course", width=140, stretch=True, anchor="w")
        self.history_tree.column("new_course", width=140, stretch=True, anchor="w")
        self.history_tree.column("total_students", width=75, stretch=False, anchor="center")
        self.history_tree.column("stats_summary", width=210, stretch=True, anchor="w")
        self.history_tree.column("madk_status", width=190, stretch=True, anchor="w")

        self.history_tree.tag_configure("MADK_DONE", background="#ecfdf5", foreground="#065f46")
        self.history_tree.tag_configure("MADK_PENDING", background="#fef3c7", foreground="#92400e")

        h_y = ttk.Scrollbar(hist_tree_box, orient="vertical", command=self.history_tree.yview)
        h_x = ttk.Scrollbar(hist_tree_box, orient="horizontal", command=self.history_tree.xview)
        self.history_tree.configure(yscrollcommand=h_y.set, xscrollcommand=h_x.set)
        self.history_tree.grid(row=0, column=0, sticky="nsew")
        h_y.grid(row=0, column=1, sticky="ns")
        h_x.grid(row=1, column=0, sticky="ew")
        hist_tree_box.rowconfigure(0, weight=1)
        hist_tree_box.columnconfigure(0, weight=1)
        self.history_tree.bind("<<TreeviewSelect>>", self.on_select_history_row)
        self._register_tree_auto_fit(self.history_tree, flex_cols=("stats_summary", "madk_status"))

        bottom_card = ttk.LabelFrame(
            v_paned,
            text=" 📋 Chi Tiết Học Viên Đã Chuyển ",
            padding=8,
        )
        v_paned.add(bottom_card, weight=3)

        st_filter_bar = tk.Frame(bottom_card, bg="#ffffff")
        st_filter_bar.pack(fill="x", pady=(0, 6))

        ttk.Entry(
            st_filter_bar, textvariable=self.history_student_search_var, width=24, font=("Segoe UI", 9)
        ).pack(side="right", padx=(4, 0))
        tk.Label(
            st_filter_bar,
            text="🔍 Tìm HV:",
            bg="#ffffff",
            font=("Segoe UI", 9, "bold"),
        ).pack(side="right")
        self.history_student_search_var.trace_add("write", lambda *_: self._render_history_students_tree())

        self.history_detail_title_lbl = tk.Label(
            st_filter_bar,
            text="Chọn 1 khóa đã chuyển ở bảng trên",
            bg="#ffffff",
            fg="#4f46e5",
            font=("Segoe UI", 9, "bold"),
        )
        self.history_detail_title_lbl.pack(side="left")

        st_box = tk.Frame(bottom_card, bg="#ffffff")
        st_box.pack(fill="both", expand=True)

        hs_cols = (
            "stt",
            "hoten",
            "cccd",
            "dob",
            "hang",
            "old_madk",
            "new_madk",
            "action",
            "dest_path",
        )
        self.history_students_tree = ttk.Treeview(
            st_box, columns=hs_cols, show="headings", selectmode="browse"
        )
        self.history_students_tree.heading("stt", text="#")
        self.history_students_tree.heading("hoten", text="Họ và tên")
        self.history_students_tree.heading("cccd", text="Số CCCD")
        self.history_students_tree.heading("dob", text="Ngày sinh")
        self.history_students_tree.heading("hang", text="Hạng")
        self.history_students_tree.heading("old_madk", text="Mã ĐK Gốc (PM Mới)")
        self.history_students_tree.heading("new_madk", text="Mã ĐK Mới (PM Cũ)")
        self.history_students_tree.heading("action", text="Thao tác")
        self.history_students_tree.heading("dest_path", text="Địa chỉ ảnh PM Cũ")

        self.history_students_tree.column("stt", width=38, stretch=False, anchor="center")
        self.history_students_tree.column("hoten", width=160, stretch=True, anchor="w")
        self.history_students_tree.column("cccd", width=105, stretch=False, anchor="center")
        self.history_students_tree.column("dob", width=85, stretch=False, anchor="center")
        self.history_students_tree.column("hang", width=48, stretch=False, anchor="center")
        self.history_students_tree.column("old_madk", width=155, stretch=False, anchor="center")
        self.history_students_tree.column("new_madk", width=155, stretch=False, anchor="center")
        self.history_students_tree.column("action", width=95, stretch=False, anchor="center")
        self.history_students_tree.column("dest_path", width=260, stretch=True, anchor="w")

        hs_y = ttk.Scrollbar(st_box, orient="vertical", command=self.history_students_tree.yview)
        hs_x = ttk.Scrollbar(st_box, orient="horizontal", command=self.history_students_tree.xview)
        self.history_students_tree.configure(yscrollcommand=hs_y.set, xscrollcommand=hs_x.set)

        self.history_students_tree.grid(row=0, column=0, sticky="nsew")
        hs_y.grid(row=0, column=1, sticky="ns")
        hs_x.grid(row=1, column=0, sticky="ew")
        st_box.rowconfigure(0, weight=1)
        st_box.columnconfigure(0, weight=1)
        self._register_tree_auto_fit(
            self.history_students_tree,
            flex_cols=("hoten", "dest_path"),
            max_col_width=680,
        )

    # ==================================================================
    # TẢI & HIỂN THỊ DANH SÁCH KHÓA HỌC ĐANG CÓ TRÊN PM MỚI VÀ PM CŨ
    # ==================================================================
    def on_load_both_course_lists(self):
        self.conn_status_lbl.configure(text="⏳ Đang tải DS khóa...", fg="#fbbf24")
        self.update_idletasks()

        def worker():
            srv = self._get_service()
            res = srv.list_both_courses(mode=self.mode_var.get())
            self.after(0, lambda: self._after_course_lists_loaded(res))

        threading.Thread(target=worker, daemon=True).start()

    def _after_course_lists_loaded(self, res: Dict[str, Any]):
        self.source_courses_data = res.get("source_courses") or []
        self.dest_courses_data = res.get("dest_courses") or []
        drv_ok = bool(res.get("drive_ok"))
        drv_msg = str(res.get("drive_msg") or "")
        errors = res.get("errors") or []

        self.drive_status_lbl.configure(
            text=drv_msg or f"🖴 Ổ ảnh: {self.server_drive_var.get()}",
            fg="#34d399" if drv_ok else "#fbbf24",
        )

        # Đảm bảo khi chuyển giữa Ô tô ↔ Mô tô, khóa đang chọn trên Combobox luôn thuộc đúng hệ đang chọn
        src_ids = {c["course_id"] for c in self.source_courses_data}
        dest_ids = {c["course_id"] for c in self.dest_courses_data}

        cur_old = extract_course_code(self.old_course_var.get())
        cur_new = extract_course_code(self.new_course_var.get())
        mode_switched_course = False

        if cur_old not in src_ids:
            new_src_default = self.source_courses_data[0]["course_id"] if self.source_courses_data else ""
            self.old_course_var.set(new_src_default)
            cur_old = new_src_default
            mode_switched_course = True

        if cur_new not in dest_ids:
            paired_dest = ""
            for c in self.source_courses_data:
                if c.get("course_id") == cur_old and c.get("paired_course") in dest_ids:
                    paired_dest = str(c["paired_course"])
                    break
            if not paired_dest and self.dest_courses_data:
                paired_dest = self.dest_courses_data[0]["course_id"]
            self.new_course_var.set(paired_dest)
            self.util_course_var.set(paired_dest)
            cur_new = paired_dest
            mode_switched_course = True

        if self.mappings:
            self.mappings[0]["oldCourse"] = cur_old
            self.mappings[0]["newCourse"] = cur_new

        self._render_source_courses_tree()
        self._render_dest_courses_tree()
        self._refresh_mapping_tree()
        self._update_pair_banner()
        self._update_viewer_card_layout()

        src_combo_vals = [
            f"{c['course_id']} ({c['student_count']} HV{(' - ' + c['hang']) if c.get('hang') else ''})"
            for c in self.source_courses_data
        ]
        dest_combo_vals = [
            f"{c['course_id']} ({c['student_count']} HV{(' - ' + c['hang']) if c.get('hang') else ''})"
            for c in self.dest_courses_data
        ]

        self.tab1_old_combo["values"] = src_combo_vals
        self.img_tab_old_combo["values"] = src_combo_vals
        self.tab1_new_combo["values"] = dest_combo_vals
        self.img_tab_new_combo["values"] = dest_combo_vals
        self.util_course_combo["values"] = dest_combo_vals
        if hasattr(self, "img_tab_course_search_var") and self.img_tab_course_search_var.get().strip():
            self._on_img_tab_course_search_changed()

        if mode_switched_course and self.preview_students:
            # Xóa dữ liệu bảng học viên của hệ cũ để tránh hiển thị nhầm khóa Ô tô khi đang ở Mô tô
            self.preview_students = []
            self.filtered_students = []
            self.selected_student = None
            for item in self.student_tree.get_children():
                self.student_tree.delete(item)
            self.preview_title_lbl.configure(text=f"Sẵn sàng: {cur_old or '?'} ↔ {cur_new or '?'}")

        if errors:
            self.conn_status_lbl.configure(text="⚠️ Lỗi SQL (Bấm ⚙️ Cấu hình)", fg="#f87171")
            for err in errors:
                self.append_log(err)
        else:
            mode_label = "Mô tô" if self.mode_var.get() == "moto" else "Ô tô"
            self.conn_status_lbl.configure(
                text=f"✓ SQL OK ({mode_label}) | Mới: {len(self.source_courses_data)} • Cũ: {len(self.dest_courses_data)}",
                fg="#34d399",
            )
            self.append_log(
                f"Đã tải DS khóa hệ {mode_label}: PM Mới ({len(self.source_courses_data)} khóa), "
                f"PM Cũ ({len(self.dest_courses_data)} khóa) | {drv_msg}"
            )

    def _render_source_courses_tree(self):
        for item in self.src_courses_tree.get_children():
            self.src_courses_tree.delete(item)

        q = self.src_course_search_var.get().strip().lower()
        filtered = [
            c
            for c in self.source_courses_data
            if not q
            or q in c["course_id"].lower()
            or q in c.get("course_name", "").lower()
            or q in c.get("hang", "").lower()
        ]
        self.src_course_count_lbl.configure(text=f"{len(filtered)}/{len(self.source_courses_data)} khóa")

        for idx, c in enumerate(filtered, 1):
            st_cnt = int(c.get("student_count") or 0)
            mig_txt = c.get("migrated_info") or "Chưa chuyển"
            row_tags = ("MIGRATED",) if c.get("is_migrated") else ()
            self.src_courses_tree.insert(
                "",
                "end",
                iid=c["course_id"],
                tags=row_tags,
                values=(
                    idx,
                    c["course_id"],
                    c.get("course_name") or "-",
                    c.get("hang") or "-",
                    st_cnt,
                    mig_txt,
                ),
            )
        self._autofit_tree_columns(self.src_courses_tree)

    def _render_dest_courses_tree(self):
        for item in self.dest_courses_tree.get_children():
            self.dest_courses_tree.delete(item)

        q = self.dest_course_search_var.get().strip().lower()
        filtered = [
            c
            for c in self.dest_courses_data
            if not q
            or q in c["course_id"].lower()
            or q in c.get("course_name", "").lower()
            or q in c.get("hang", "").lower()
        ]
        self.dest_course_count_lbl.configure(text=f"{len(filtered)}/{len(self.dest_courses_data)} khóa")

        for idx, c in enumerate(filtered, 1):
            st_cnt = int(c.get("student_count") or 0)
            mig_txt = c.get("migrated_info") or "-"
            row_tags = ("MIGRATED",) if c.get("is_migrated") else ()
            self.dest_courses_tree.insert(
                "",
                "end",
                iid=c["course_id"],
                tags=row_tags,
                values=(
                    idx,
                    c["course_id"],
                    c.get("course_name") or "-",
                    c.get("hang") or "-",
                    st_cnt,
                    mig_txt,
                ),
            )
        self._autofit_tree_columns(self.dest_courses_tree)

    def on_select_source_course_from_list(self, _event=None):
        sel = self.src_courses_tree.selection()
        if not sel:
            return
        course_id = str(sel[0]).strip()
        if course_id:
            self.old_course_var.set(course_id)
            # Nếu khóa này đã từng chuyển sang PM Cũ, tự động điền luôn khóa đích tương ứng để tiện so sánh 2 bên
            for c in self.source_courses_data:
                if c.get("course_id") == course_id and c.get("paired_course"):
                    paired = str(c["paired_course"]).strip()
                    if paired:
                        self.new_course_var.set(paired)
                        self.util_course_var.set(paired)
                    break
            if len(self.mappings) == 1:
                self.mappings[0]["oldCourse"] = course_id
                if self.new_course_var.get().strip():
                    self.mappings[0]["newCourse"] = extract_course_code(self.new_course_var.get())
                self._refresh_mapping_tree()
            self.append_log(f"Đã chọn Khóa Nguồn (PM Mới): {course_id}")

    def on_select_dest_course_from_list(self, _event=None):
        sel = self.dest_courses_tree.selection()
        if not sel:
            return
        course_id = str(sel[0]).strip()
        if course_id:
            self.new_course_var.set(course_id)
            self.util_course_var.set(course_id)
            # Nếu khóa đích này đã có lịch sử nhận từ khóa PM Mới, tự động điền luôn khóa nguồn tương ứng
            for c in self.dest_courses_data:
                if c.get("course_id") == course_id and c.get("paired_course"):
                    paired = str(c["paired_course"]).strip()
                    if paired:
                        self.old_course_var.set(paired)
                    break
            if len(self.mappings) == 1:
                self.mappings[0]["newCourse"] = course_id
                if self.old_course_var.get().strip():
                    self.mappings[0]["oldCourse"] = extract_course_code(self.old_course_var.get())
                self._refresh_mapping_tree()
            self.append_log(f"Đã chọn Khóa Đích (PM Cũ): {course_id}")

    def on_smart_open_course_images(self, is_source: bool):
        old_c = extract_course_code(self.old_course_var.get())
        new_c = extract_course_code(self.new_course_var.get())
        self.old_course_var.set(old_c)
        self.new_course_var.set(new_c)
        if old_c and new_c:
            self.on_compare_images()
        else:
            self.on_preview_course(is_source=is_source)

    def on_jump_to_image_tab_and_compare(self):
        self.old_course_var.set(extract_course_code(self.old_course_var.get()))
        self.new_course_var.set(extract_course_code(self.new_course_var.get()))
        self.notebook.select(self.tab_image_viewer)
        if self.old_course_var.get() and self.new_course_var.get():
            self.on_compare_images()

    # ==================================================================
    # CÁC HÀM XỬ LÝ SỰ KIỆN GIAO DIỆN CHUNG
    # ==================================================================
    def append_log(self, msg: str):
        now = datetime.datetime.now().strftime("%H:%M:%S")
        self.log_text.insert("end", f"[{now}] {msg}\n")
        self.log_text.see("end")

    def _reset_filters(self):
        self.search_var.set("")
        self.status_filter_var.set("ALL")
        self._highlight_active_filter_pill()
        self._apply_student_filter()

    def _refresh_mapping_tree(self):
        for item in self.map_tree.get_children():
            self.map_tree.delete(item)

        drv = self.server_drive_var.get().strip() or "D:\\"
        for idx, m in enumerate(self.mappings, 1):
            old_c = extract_course_code(m["oldCourse"])
            new_c = extract_course_code(m["newCourse"])
            self.map_tree.insert(
                "",
                "end",
                iid=str(idx - 1),
                values=(idx, old_c, new_c, f"Địa chỉ ảnh ({drv})"),
            )
        self._autofit_tree_columns(self.map_tree)

    def on_select_mapping_row(self, _event=None):
        sel = self.map_tree.selection()
        if not sel:
            return
        idx = int(sel[0])
        if 0 <= idx < len(self.mappings):
            self.old_course_var.set(self.mappings[idx]["oldCourse"])
            self.new_course_var.set(self.mappings[idx]["newCourse"])
            if self.mappings[idx]["newCourse"].strip():
                self.util_course_var.set(self.mappings[idx]["newCourse"].strip())

    def on_add_mapping(self):
        old_c = extract_course_code(self.old_course_var.get())
        new_c = extract_course_code(self.new_course_var.get())
        if not old_c or not new_c:
            messagebox.showwarning("Thiếu thông tin", "Vui lòng chọn hoặc nhập cả Mã Khóa Nguồn và Mã Khóa Đích.")
            return
        self.old_course_var.set(old_c)
        self.new_course_var.set(new_c)
        self.mappings.append({"oldCourse": old_c, "newCourse": new_c})
        self._save_persisted_app_state()
        self._refresh_mapping_tree()

    def on_update_mapping(self):
        sel = self.map_tree.selection()
        idx = int(sel[0]) if sel else 0
        if idx >= len(self.mappings):
            idx = 0
        old_c = extract_course_code(self.old_course_var.get())
        new_c = extract_course_code(self.new_course_var.get())
        if not old_c or not new_c:
            messagebox.showwarning("Thiếu thông tin", "Vui lòng chọn cả Mã Khóa Nguồn và Mã Khóa Đích.")
            return
        self.old_course_var.set(old_c)
        self.new_course_var.set(new_c)
        self.mappings[idx] = {"oldCourse": old_c, "newCourse": new_c}
        self._save_persisted_app_state()
        self._refresh_mapping_tree()

    def on_remove_mapping(self):
        sel = self.map_tree.selection()
        if not sel:
            return
        idx = int(sel[0])
        if len(self.mappings) <= 1:
            messagebox.showwarning("Không thể xóa", "Cần giữ lại ít nhất 1 dòng ghép cặp mã khóa học.")
            return
        self.mappings.pop(idx)
        self._save_persisted_app_state()
        self._refresh_mapping_tree()

    def on_test_connection(self):
        self._save_persisted_app_state()
        self.conn_status_lbl.configure(text="⏳ Đang kiểm tra...", fg="#fbbf24")
        self.update_idletasks()

        def worker():
            srv = self._get_service()
            ok, msg = srv.test_connections(self.mode_var.get())
            self.after(0, lambda: self._after_test_conn(ok, msg))

        threading.Thread(target=worker, daemon=True).start()

    def _after_test_conn(self, ok: bool, msg: str):
        if ok:
            self.conn_status_lbl.configure(text="✓ Kết nối OK", fg="#34d399")
            self.append_log(msg)
            self.on_load_both_course_lists()
            messagebox.showinfo("Kết nối thành công", msg)
        else:
            self.conn_status_lbl.configure(text="✗ Lỗi kết nối SQL", fg="#f87171")
            self.append_log(f"LỖI KẾT NỐI: {msg}")
            messagebox.showerror("Lỗi kết nối SQL Server", msg)

    # ==================================================================
    # XEM 1 KHÓA HOẶC ĐỐI CHIẾU HÌNH ẢNH 2 BÊN QUA ĐỊA CHỈ ẢNH
    # ==================================================================
    def on_preview_course(self, is_source: bool):
        old_c = extract_course_code(self.old_course_var.get())
        new_c = extract_course_code(self.new_course_var.get())
        self.old_course_var.set(old_c)
        self.new_course_var.set(new_c)

        target_course = old_c if is_source else new_c
        if not target_course:
            messagebox.showwarning("Thiếu mã khóa", "Vui lòng chọn hoặc nhập mã khóa học cần xem.")
            return

        # Nếu cả 2 khóa Nguồn (PM Mới) và Đích (PM Cũ) đều đã được chọn và cùng hệ, ưu tiên chạy chế độ So Sánh 2 Bên
        # nếu người dùng nhấp đúp từ Tab 1 để thấy ngay 2 hình ảnh!
        self.notebook.select(self.tab_image_viewer)
        self.view_mode = "source" if is_source else "dest"
        self.preview_course_id = target_course
        self.preview_source_course_id = old_c or target_course
        self._update_viewer_card_layout()
        self.preview_title_lbl.configure(text=f"Đang kết nối ảnh {target_course}...")

        def worker():
            srv = self._get_service()
            try:
                cur_mode = self.mode_var.get()
                rows = srv.get_course_preview(target_course, is_source=is_source, mode=cur_mode)
                self.after(0, lambda: self._after_single_preview_loaded(target_course, is_source, rows))
            except Exception as e:
                self.after(0, lambda: messagebox.showerror("Lỗi tải dữ liệu", str(e)))

        threading.Thread(target=worker, daemon=True).start()

    def _after_single_preview_loaded(
        self,
        course_id: str,
        is_source: bool,
        rows: List[Dict[str, Any]],
    ):
        loai = "PM Mới" if is_source else "PM Cũ"
        normalized: List[Dict[str, Any]] = []
        exist_count = 0
        missing_count = 0

        for idx, r in enumerate(rows, 1):
            cccd = str(r.get("cccd") or "").strip()
            madk = str(r.get("MaDK") or "").strip()
            p = str(r.get("DuongDanAnh") or "").strip()
            raw_db_p = str(r.get("raw_db_path") or p).strip()
            f_exists = bool(r.get("file_exists"))
            f_kb = r.get("file_size_kb") or 0.0

            if f_exists:
                exist_count += 1
                st_code = "MATCH"
                st_text = f"✅ Có ảnh ({f_kb} KB)" if f_kb > 0 else "✅ Có địa chỉ ảnh"
                detail_txt = f"Đã kết nối thành công ảnh bên {loai} ({p}) — Chọn khóa còn lại và bấm 'SO SÁNH ẢNH 2 PHẦN MỀM' để đối chiếu 2 bên"
            else:
                missing_count += 1
                st_code = "MISSING_DEST" if not is_source else "MISSING_BOTH"
                st_text = "❌ Chưa thấy file ảnh"
                detail_txt = f"Chưa tìm thấy file ảnh tại địa chỉ bên {loai}"

            normalized.append(
                {
                    "stt": idx,
                    "HoVaTen": r.get("HoVaTen") or "",
                    "cccd": cccd,
                    "MaDK": madk,
                    "src_MaDK": madk if is_source else "",
                    "dest_MaDK": madk if not is_source else "",
                    "dob": r.get("dob"),
                    "hang": r.get("hang") or "",
                    "src_info": (r.get("formatted_info") or {}) if is_source else {},
                    "dest_info": (r.get("formatted_info") or {}) if not is_source else {},
                    "raw_src_db_path": raw_db_p if is_source else "",
                    "raw_dest_db_path": raw_db_p if not is_source else "",
                    "DuongDanAnh": p,
                    "src_path": p if is_source else "",
                    "dest_path": p if not is_source else "",
                    "src_file_exists": f_exists if is_source else False,
                    "dest_file_exists": f_exists if not is_source else False,
                    "src_size_kb": f_kb if is_source else 0.0,
                    "dest_size_kb": f_kb if not is_source else 0.0,
                    "similarity_pct": 100.0 if f_exists else 0.0,
                    "status_code": st_code,
                    "status_text": st_text,
                    "detail_text": detail_txt,
                }
            )

        self.preview_students = normalized
        self.preview_title_lbl.configure(text=f"Đang xem {loai}: {course_id}")
        self.kpi_total_lbl.configure(text=f"📋 Tất cả: {len(rows)}")
        self.kpi_match_lbl.configure(text=f"✅ Có ảnh: {exist_count}")
        self.kpi_mismatch_lbl.configure(text="⚠️ Khác ảnh: 0")
        self.kpi_missing_dest_lbl.configure(text=f"❌ Thiếu ảnh: {missing_count}")
        self.kpi_missing_both_lbl.configure(text="❌ Thiếu cả 2: 0")

        self._apply_student_filter()
        self.append_log(
            f"Đã kết nối khóa {loai} [{course_id}]: Có ảnh = {exist_count}/{len(rows)}, Thiếu = {missing_count}."
        )

    def on_compare_images(self):
        old_c = extract_course_code(self.old_course_var.get())
        new_c = extract_course_code(self.new_course_var.get())
        self.old_course_var.set(old_c)
        self.new_course_var.set(new_c)

        if not old_c or not new_c:
            messagebox.showwarning(
                "Thiếu mã khóa",
                "Vui lòng chọn đầy đủ cả Mã Khóa Nguồn (PM Mới) và Mã Khóa Đích (PM Cũ).",
            )
            return

        self.notebook.select(self.tab_image_viewer)
        self.view_mode = "compare"
        self.preview_course_id = new_c
        self.preview_source_course_id = old_c
        self._update_viewer_card_layout()
        self.btn_compare_imgs.configure(state="disabled", text="⏳ Đang so sánh...")
        self.preview_title_lbl.configure(text=f"Đang so sánh: {old_c} ↔ {new_c}...")

        def worker():
            srv = self._get_service()
            try:
                cur_mode = self.mode_var.get()
                result = srv.compare_course_images(
                    old_course=old_c,
                    new_course=new_c,
                    mode=cur_mode,
                )
                self.after(0, lambda: self._after_compare_loaded(old_c, new_c, result))
            except Exception as e:
                self.after(0, lambda: self._after_compare_error(str(e)))

        threading.Thread(target=worker, daemon=True).start()

    def _after_compare_error(self, err_msg: str):
        self.btn_compare_imgs.configure(state="normal", text="🔍 SO SÁNH 2 KHÓA")
        self.append_log(f"LỖI SO SÁNH ẢNH: {err_msg}")
        messagebox.showerror("Lỗi so sánh hình ảnh", err_msg)

    def _after_compare_loaded(
        self,
        old_c: str,
        new_c: str,
        result: Dict[str, Any],
    ):
        self.btn_compare_imgs.configure(state="normal", text="🔍 SO SÁNH 2 KHÓA")
        rows = result["rows"]
        stats = result["stats"]

        self.preview_students = rows
        self.preview_title_lbl.configure(text=f"So sánh: {old_c} ↔ {new_c}")

        self.kpi_total_lbl.configure(text=f"📋 Tất cả: {len(rows)}")
        self.kpi_match_lbl.configure(text=f"✅ Giống nhau: {stats['match']}")
        self.kpi_mismatch_lbl.configure(text=f"⚠️ Khác ảnh: {stats['mismatch']}")
        self.kpi_missing_dest_lbl.configure(text=f"❌ Thiếu ảnh PM Cũ: {stats['missing_dest']}")
        self.kpi_missing_both_lbl.configure(text=f"🆕 Chưa có HV ở PM Cũ: {stats.get('not_migrated', 0)}")

        self._apply_student_filter()
        self.append_log(
            f"So sánh 2 phần mềm [{old_c} ↔ {new_c}]: Giống nhau={stats['match']}, "
            f"Khác ảnh={stats['mismatch']}, Thiếu ảnh PM Cũ={stats['missing_dest']}, "
            f"Chưa có HV ở PM Cũ={stats.get('not_migrated', 0)}."
        )

    def _apply_student_filter(self):
        q = self.search_var.get().strip().lower()
        st_filter = self.status_filter_var.get()

        filtered = []
        for s in self.preview_students:
            if st_filter != "ALL" and s.get("status_code") != st_filter:
                continue
            if q:
                if (
                    q not in str(s.get("HoVaTen") or "").lower()
                    and q not in str(s.get("cccd") or "").lower()
                    and q not in str(s.get("src_MaDK") or s.get("MaDK") or "").lower()
                    and q not in str(s.get("dest_MaDK") or "").lower()
                    and q not in str(s.get("DuongDanAnh") or "").lower()
                ):
                    continue
            filtered.append(s)

        self.filtered_students = filtered

        for item in self.student_tree.get_children():
            self.student_tree.delete(item)

        for idx, s in enumerate(self.filtered_students, 1):
            cccd = str(s.get("cccd") or "").strip()
            src_madk = str(s.get("src_MaDK") or (s.get("MaDK") if self.view_mode != "dest" else "") or "").strip()
            dest_madk = str(s.get("dest_MaDK") or (s.get("MaDK") if self.view_mode == "dest" else "") or "").strip()

            src_madk_col = src_madk if src_madk else "-"
            dest_madk_col = dest_madk if dest_madk else "(Chưa có ở PM Cũ)"

            tag = s.get("status_code") or ""
            self.student_tree.insert(
                "",
                "end",
                iid=str(idx - 1),
                tags=(tag,),
                values=(
                    idx,
                    s.get("HoVaTen") or "",
                    cccd,
                    src_madk_col,
                    dest_madk_col,
                    s.get("status_text") or "",
                ),
            )
        self._autofit_tree_columns(self.student_tree)

        if self.filtered_students:
            self.student_tree.selection_set("0")
            self.on_select_student_row()

    # ==================================================================
    # HIỂN THỊ & SO SÁNH TRỰC QUAN 2 HÌNH ẢNH (PM MỚI ↔ PM CŨ)
    # ==================================================================
    def _compute_effective_image_box_size(self) -> Tuple[int, int]:
        preset_w, preset_h = self.current_img_size
        if preset_w > 0 and preset_h > 0:
            return preset_w, preset_h

        try:
            grid_w = self.photos_grid.winfo_width()
            grid_h = self.photos_grid.winfo_height()
            if grid_w > 160 and grid_h > 140:
                avail_w = max(165, min(285, (grid_w // 2) - 36))
                avail_h = max(205, min(355, grid_h - 110))
                if avail_w * 1.28 > avail_h:
                    avail_w = int(avail_h / 1.28)
                else:
                    avail_h = int(avail_w * 1.28)
                return max(145, avail_w), max(185, avail_h)
        except Exception:
            pass
        return 210, 270

    def _on_photos_grid_resize(self, _event=None):
        if self.current_img_size != (0, 0) or not self.selected_student:
            return
        if self._resize_job:
            self.after_cancel(self._resize_job)
        self._resize_job = self.after(120, self._rerender_current_portraits)

    def _render_diff_heatmap_to_label(
        self,
        src_bytes: Optional[bytes],
        dest_bytes: Optional[bytes],
        target_lbl: tk.Label,
        box_size: Tuple[int, int],
    ):
        """
        Tạo ảnh Soi Điểm Khác Biệt (Pixel Diff Heatmap) giữa Ảnh PM Mới và Ảnh PM Cũ:
        - Những điểm ảnh giống nhau được hiển thị nền xám xanh dịu.
        - Những điểm ảnh KHÁC NHAU giữa 2 phần mềm được tô nổi bật bằng màu ĐỎ TƯƠI.
        """
        w_px, h_px = box_size
        if not src_bytes or not dest_bytes:
            target_lbl.configure(
                image="",
                text="Cần có đủ cả 2 ảnh\n(PM Mới & PM Cũ)\nđể soi điểm khác biệt",
                width=24,
                height=12,
            )
            return None, "Chưa đủ 2 ảnh để soi"

        try:
            from PIL import Image, ImageChops, ImageOps, ImageTk  # type: ignore

            resample = getattr(Image, "Resampling", Image).LANCZOS
            img_a = Image.open(io.BytesIO(src_bytes)).convert("RGB")
            img_b = Image.open(io.BytesIO(dest_bytes)).convert("RGB")

            # Chuẩn hóa kích thước ảnh B theo ảnh A trước khi trừ điểm ảnh
            if img_a.size != img_b.size:
                img_b = img_b.resize(img_a.size, resample)

            diff = ImageChops.difference(img_a, img_b).convert("L")
            # Tạo mặt nạ những vùng sai khác vượt ngưỡng nén (> 22/255)
            mask = diff.point(lambda p: 255 if p > 22 else 0)
            diff_pixels = sum(1 for p in mask.getdata() if p > 0)
            total_pixels = max(1, mask.size[0] * mask.size[1])
            diff_ratio_pct = round((diff_pixels / total_pixels) * 100.0, 1)

            # Ảnh nền mờ để dễ định vị khuôn mặt
            gray_base = img_a.convert("L")
            dimmed = Image.merge(
                "RGB",
                (
                    gray_base.point(lambda p: int(p * 0.55 + 80)),
                    gray_base.point(lambda p: int(p * 0.62 + 85)),
                    gray_base.point(lambda p: int(p * 0.58 + 80)),
                ),
            )
            red_layer = Image.new("RGB", img_a.size, (239, 68, 68))
            highlighted = Image.composite(red_layer, dimmed, mask)

            fitted = ImageOps.contain(highlighted, (w_px, h_px), method=resample)
            canvas_img = Image.new("RGB", (w_px, h_px), (241, 245, 249))
            offset_x = (w_px - fitted.width) // 2
            offset_y = (h_px - fitted.height) // 2
            canvas_img.paste(fitted, (offset_x, offset_y))

            tk_img = ImageTk.PhotoImage(canvas_img)
            target_lbl.configure(image=tk_img, text="", width=w_px, height=h_px)

            if diff_ratio_pct <= 2.5:
                return tk_img, "✅ Không có vùng lệch đáng kể (2 ảnh trùng khớp)"
            return tk_img, f"⚠️ Phát hiện {diff_ratio_pct}% diện tích khác biệt (vùng màu ĐỎ)"
        except Exception as e:
            target_lbl.configure(image="", text=f"Lỗi soi ảnh:\n{e}", width=24, height=12)
            return None, "Lỗi xử lý ảnh"

    def on_flip_blink_once(self):
        self.blink_showing_dest = not self.blink_showing_dest
        self._render_blink_frame()

    def _on_toggle_auto_blink(self):
        if self.blink_auto_var.get():
            self._schedule_next_blink()
        else:
            self._stop_auto_blink()

    def _stop_auto_blink(self):
        if self._blink_job:
            try:
                self.after_cancel(self._blink_job)
            except Exception:
                pass
            self._blink_job = None

    def _schedule_next_blink(self):
        self._stop_auto_blink()
        if not self.blink_auto_var.get() or self.compare_visual_mode_var.get() != "blink":
            return
        self.blink_showing_dest = not self.blink_showing_dest
        self._render_blink_frame()
        self._blink_job = self.after(750, self._schedule_next_blink)

    def _render_blink_frame(self):
        if self.compare_visual_mode_var.get() != "blink":
            return
        box_sz = self._compute_effective_image_box_size()
        if self.blink_showing_dest:
            self.diff_card_hdr.configure(
                text="🟩 ĐANG HIỂN THỊ: ẢNH PHẦN MỀM CŨ (Bấm 'Đổi Mới/Cũ' để lật)",
                bg="#d1fae5",
                fg="#065f46",
            )
            self.photo_diff_ref, dim_txt = self._render_bytes_to_label(
                self.current_dest_bytes,
                self.photo_diff_lbl,
                "CHƯA CÓ ẢNH PM CŨ",
                box_sz,
            )
            self.diff_meta_lbl.configure(text=f"Ảnh PM Cũ ({dim_txt or 'Trống'})")
        else:
            self.diff_card_hdr.configure(
                text="🟦 ĐANG HIỂN THỊ: ẢNH PHẦN MỀM MỚI (Bấm 'Đổi Mới/Cũ' để lật)",
                bg="#dbeafe",
                fg="#1e40af",
            )
            self.photo_diff_ref, dim_txt = self._render_bytes_to_label(
                self.current_src_bytes,
                self.photo_diff_lbl,
                "CHƯA CÓ ẢNH PM MỚI",
                box_sz,
            )
            self.diff_meta_lbl.configure(text=f"Ảnh PM Mới ({dim_txt or 'Trống'})")

    def _rerender_current_portraits(self):
        if not self.selected_student:
            return
        box_sz = self._compute_effective_image_box_size()
        v_mode = self.compare_visual_mode_var.get()

        if v_mode == "blink":
            self._render_blink_frame()
            return

        self.photo_src_ref, _ = self._render_bytes_to_label(
            self.current_src_bytes,
            self.photo_src_lbl,
            "Chưa có ảnh PM Mới",
            box_sz,
        )
        self.photo_dest_ref, _ = self._render_bytes_to_label(
            self.current_dest_bytes,
            self.photo_dest_lbl,
            "Chưa có ảnh PM Cũ",
            box_sz,
        )
        if v_mode == "diff_map":
            self.photo_diff_ref, diff_txt = self._render_diff_heatmap_to_label(
                self.current_src_bytes,
                self.current_dest_bytes,
                self.photo_diff_lbl,
                box_sz,
            )
            self.diff_meta_lbl.configure(text=diff_txt)

    def on_change_image_size_preset(self, _event=None):
        idx = self.size_combo.current()
        if 0 <= idx < len(IMAGE_SIZE_PRESETS):
            self.current_img_size = IMAGE_SIZE_PRESETS[idx][1]
            self.on_select_student_row()

    def on_step_student(self, delta: int):
        if not self.filtered_students:
            return
        sel = self.student_tree.selection()
        cur_idx = int(sel[0]) if sel else 0
        next_idx = max(0, min(len(self.filtered_students) - 1, cur_idx + delta))
        iid = str(next_idx)
        self.student_tree.selection_set(iid)
        self.student_tree.see(iid)
        self.on_select_student_row()

    def _render_bytes_to_label(
        self,
        raw_bytes: Optional[bytes],
        target_lbl: tk.Label,
        empty_text: str,
        box_size: Tuple[int, int],
    ):
        w_px, h_px = box_size
        if not raw_bytes:
            target_lbl.configure(image="", text=empty_text, width=24, height=12)
            return None, ""
        try:
            from PIL import Image, ImageOps, ImageTk  # type: ignore

            pil_img = Image.open(io.BytesIO(raw_bytes))
            orig_w, orig_h = pil_img.size
            fmt = pil_img.format or "IMG"
            pil_rgb = pil_img.convert("RGB")
            resample = getattr(Image, "Resampling", Image).LANCZOS
            fitted = ImageOps.contain(pil_rgb, (w_px, h_px), method=resample)
            canvas_img = Image.new("RGB", (w_px, h_px), (241, 245, 249))
            offset_x = (w_px - fitted.width) // 2
            offset_y = (h_px - fitted.height) // 2
            canvas_img.paste(fitted, (offset_x, offset_y))

            tk_img = ImageTk.PhotoImage(canvas_img)
            target_lbl.configure(image=tk_img, text="", width=w_px, height=h_px)
            kb = round(len(raw_bytes) / 1024, 1)
            return tk_img, f"{fmt} • {orig_w}×{orig_h} px • {kb} KB"
        except Exception as e:
            target_lbl.configure(image="", text=f"Lỗi đọc ảnh:\n{e}", width=24, height=12)
            return None, "Lỗi định dạng ảnh"

    def on_select_student_row(self, _event=None):
        sel = self.student_tree.selection()
        if not sel:
            return
        idx = int(sel[0])
        if idx < 0 or idx >= len(self.filtered_students):
            return

        st = self.filtered_students[idx]
        self.selected_student = st

        cccd = str(st.get("cccd") or "").strip()
        hoten = st.get("HoVaTen") or ""
        hang = st.get("hang") or ""
        src_madk = str(st.get("src_MaDK") or (st.get("MaDK") if self.view_mode != "dest" else "") or "").strip()
        dest_madk = str(st.get("dest_MaDK") or (st.get("MaDK") if self.view_mode == "dest" else "") or "").strip()
        src_cccd = str(st.get("src_cccd") or (cccd if self.view_mode != "dest" else "") or "").strip()
        dest_cccd = str(st.get("dest_cccd") or (cccd if self.view_mode == "dest" else "") or "").strip()
        src_hoten = str(st.get("src_HoVaTen") or (hoten if self.view_mode != "dest" else "") or "").strip()
        dest_hoten = str(st.get("dest_HoVaTen") or (hoten if self.view_mode == "dest" else "") or "").strip()

        src_info: Dict[str, Any] = st.get("src_info") or {}
        dest_info: Dict[str, Any] = st.get("dest_info") or {}

        dob_disp = src_info.get("dob") or dest_info.get("dob") or st.get("dob") or "-"
        gt_disp = src_info.get("GioiTinh") or dest_info.get("GioiTinh") or ""
        hang_disp = src_info.get("hang_display") or dest_info.get("hang_display") or hang or "-"

        self.student_name_banner.configure(
            text=(
                f"[{idx + 1}/{len(self.filtered_students)}]  {hoten}   •   "
                f"NS: {dob_disp}{(' (' + gt_disp + ')') if gt_disp and gt_disp != '-' else ''}   •   "
                f"CCCD: {cccd}   •   Hạng: {hang_disp}"
            )
        )

        # Hiển thị rõ ràng thông tin định danh trên từng khung để kiểm chứng cùng 1 học viên
        if src_madk or src_hoten:
            s_dob = src_info.get("dob") or dob_disp
            s_gt = src_info.get("GioiTinh") or "-"
            s_hang = src_info.get("hang_display") or hang or "-"
            s_tt = src_info.get("TT_XuLy_Label") or "-"
            self.src_id_lbl.configure(
                text=(
                    f"Họ tên: {src_hoten or hoten}  |  NS: {s_dob} ({s_gt})  |  Hạng: {s_hang}\n"
                    f"CCCD: {src_cccd or cccd}  |  Mã ĐK Mới: {src_madk or '-'}  |  TT: {s_tt}"
                ),
                bg="#eff6ff",
                fg="#1e3a8a",
            )
        else:
            self.src_id_lbl.configure(
                text="Chưa chọn/chưa tải khóa PM Mới",
                bg="#f1f5f9",
                fg="#64748b",
            )

        if dest_madk or dest_hoten:
            d_dob = dest_info.get("dob") or dob_disp
            d_gt = dest_info.get("GioiTinh") or "-"
            d_hang = dest_info.get("hang_display") or hang or "-"
            d_tt = dest_info.get("TT_XuLy_Label") or "-"
            self.dest_id_lbl.configure(
                text=(
                    f"Họ tên: {dest_hoten or hoten}  |  NS: {d_dob} ({d_gt})  |  Hạng: {d_hang}\n"
                    f"CCCD: {dest_cccd or cccd}  |  Mã ĐK Cũ: {dest_madk or '-'}  |  TT: {d_tt}"
                ),
                bg="#ecfdf5",
                fg="#065f46",
            )
        else:
            self.dest_id_lbl.configure(
                text="🆕 Học viên này chưa có trong khóa PM Cũ đang chọn\n(Không lấy ảnh của học viên khác để so sánh)",
                bg="#fef3c7",
                fg="#92400e",
            )

        # Đổ dữ liệu vào Bảng Đối Chiếu Thông Tin Học Viên (PM Mới ↔ PM Cũ)
        if hasattr(self, "student_info_compare_tree"):
            for item_id in self.student_info_compare_tree.get_children():
                self.student_info_compare_tree.delete(item_id)

            has_src = bool(src_madk or src_hoten or src_info)
            has_dest = bool(dest_madk or dest_hoten or dest_info)

            def _cmp_badge(v_src: str, v_dest: str, is_code_field: bool = False) -> Tuple[str, str]:
                if not has_src:
                    return ("Đang xem PM Cũ", "INFO")
                if not has_dest:
                    return ("🆕 Chưa có ở Cũ", "MISSING")
                s_clean = (v_src or "").strip()
                d_clean = (v_dest or "").strip()
                if is_code_field:
                    return ("🔗 Đã ghép cặp", "INFO")
                if s_clean.lower() == d_clean.lower():
                    return ("✅ Khớp", "SAME")
                return ("⚠️ Khác nhau", "DIFF")

            s_name_v = (src_info.get("HoVaTen") or src_hoten or "-") if has_src else "-"
            d_name_v = (dest_info.get("HoVaTen") or dest_hoten or "-") if has_dest else "(Chưa có)"

            s_cccd_v = (
                f"{src_info.get('cccd') or src_cccd or '-'} (Cấp: {src_info.get('NgayCapCMT') or '-'})"
                if has_src
                else "-"
            )
            d_cccd_v = (
                f"{dest_info.get('cccd') or dest_cccd or '-'} (Cấp: {dest_info.get('NgayCapCMT') or '-'})"
                if has_dest
                else "(Chưa có)"
            )

            s_dob_v = f"{src_info.get('dob') or '-'} • {src_info.get('GioiTinh') or '-'}" if has_src else "-"
            d_dob_v = f"{dest_info.get('dob') or '-'} • {dest_info.get('GioiTinh') or '-'}" if has_dest else "(Chưa có)"

            s_madk_v = (
                f"{src_madk or '-'} (SHS: {src_info.get('SoHoSo') or '-'})" if has_src else "-"
            )
            d_madk_v = (
                f"{dest_madk or '-'} (SHS: {dest_info.get('SoHoSo') or '-'})" if has_dest else "(Chưa có)"
            )

            s_kh_v = (
                f"{src_info.get('MaKhoaHoc') or '-'} • Hạng: {src_info.get('hang_display') or '-'}"
                if has_src
                else "-"
            )
            d_kh_v = (
                f"{dest_info.get('MaKhoaHoc') or '-'} • Hạng: {dest_info.get('hang_display') or '-'}"
                if has_dest
                else "(Chưa có)"
            )

            s_addr_v = (src_info.get("NoiTT") or "-") if has_src else "-"
            d_addr_v = (dest_info.get("NoiTT") or "-") if has_dest else "(Chưa có)"

            s_tt_v = (src_info.get("TT_XuLy_Label") or "-") if has_src else "-"
            d_tt_v = (dest_info.get("TT_XuLy_Label") or "-") if has_dest else "(Chưa có)"

            s_tn_v = (
                f"CNTN: {src_info.get('SoGiayCNTN') or '-'} | QĐ: {src_info.get('SoQuyetDinhTN') or '-'} ({src_info.get('NgayRaQDTN') or '-'})"
                if has_src
                else "-"
            )
            d_tn_v = (
                f"CNTN: {dest_info.get('SoGiayCNTN') or '-'} | QĐ: {dest_info.get('SoQuyetDinhTN') or '-'} | Sổ: {dest_info.get('SoSoTN') or '-'}"
                if has_dest
                else "(Chưa có)"
            )

            s_dt_v = (
                f"{src_info.get('TGBatDau') or '-'} ➔ {src_info.get('TGKetThuc') or '-'} (Sửa: {src_info.get('NgaySua') or '-'})"
                if has_src
                else "-"
            )
            d_dt_v = (
                f"{dest_info.get('TGBatDau') or '-'} ➔ {dest_info.get('TGKetThuc') or '-'} (Sửa: {dest_info.get('NgaySua') or '-'})"
                if has_dest
                else "(Chưa có)"
            )

            compare_rows = [
                ("1. Họ và tên", s_name_v, d_name_v, _cmp_badge(s_name_v, d_name_v)),
                (
                    "2. Số CCCD & Ngày cấp",
                    s_cccd_v,
                    d_cccd_v,
                    _cmp_badge(src_info.get("cccd") or src_cccd, dest_info.get("cccd") or dest_cccd),
                ),
                ("3. Ngày sinh & Giới tính", s_dob_v, d_dob_v, _cmp_badge(s_dob_v, d_dob_v)),
                ("4. Mã ĐK (MaDK) & Số HS", s_madk_v, d_madk_v, _cmp_badge(s_madk_v, d_madk_v, is_code_field=True)),
                (
                    "5. Khóa học & Hạng GPLX/ĐT",
                    s_kh_v,
                    d_kh_v,
                    _cmp_badge(src_info.get("hang_display") or "", dest_info.get("hang_display") or ""),
                ),
                ("6. Địa chỉ thường trú", s_addr_v, d_addr_v, _cmp_badge(s_addr_v, d_addr_v)),
                ("7. Trạng thái (TT_XuLy)", s_tt_v, d_tt_v, _cmp_badge(s_tt_v, d_tt_v)),
                ("8. Giấy CNTN / Số QĐ / Sổ", s_tn_v, d_tn_v, _cmp_badge(s_tn_v, d_tn_v, is_code_field=True)),
                ("9. Thời gian ĐT & Ngày sửa", s_dt_v, d_dt_v, _cmp_badge(s_dt_v, d_dt_v, is_code_field=True)),
            ]

            for f_label, sv, dv, (status_lbl, tag_name) in compare_rows:
                self.student_info_compare_tree.insert(
                    "",
                    "end",
                    values=(f_label, sv, dv, status_lbl),
                    tags=(tag_name,),
                )
            self._autofit_tree_columns(self.student_info_compare_tree)

        box_sz = self._compute_effective_image_box_size()

        # 1. Kết nối & đọc ảnh từ địa chỉ PM Mới
        src_path = str(st.get("src_path") or "").strip()
        src_bytes = read_student_image_bytes(src_path) if src_path else None
        self.current_src_bytes = src_bytes

        src_empty_msg = (
            "Đang chỉ xem riêng PM Cũ\n(Bấm 'SO SÁNH 2 KHÓA'\nđể tải cả ảnh PM Mới)"
            if self.view_mode == "dest" and not src_path
            else f"KHÔNG TÌM THẤY ẢNH PM MỚI\n{os.path.basename(src_path) if src_path else '(Chưa có địa chỉ)'}"
        )
        self.photo_src_ref, src_dim = self._render_bytes_to_label(
            src_bytes,
            self.photo_src_lbl,
            src_empty_msg,
            box_sz,
        )
        self.src_meta_lbl.configure(
            text=f"✅ Có ảnh ({src_dim})" if src_bytes else "❌ Chưa có ảnh PM Mới",
            fg="#065f46" if src_bytes else "#be123c",
        )

        # 2. Kết nối & đọc ảnh từ địa chỉ PM Cũ (CHỈ khi học viên thực sự tồn tại ở khóa PM Cũ)
        dest_path = str(st.get("dest_path") or "").strip() if (dest_madk or self.view_mode == "dest") else ""
        dest_bytes = read_student_image_bytes(dest_path) if dest_path else None
        self.current_dest_bytes = dest_bytes

        if not dest_madk and self.view_mode == "compare":
            dest_empty_msg = "HỌC VIÊN CHƯA CÓ Ở KHÓA PM CŨ\n(CCCD này chưa được chuyển sang khóa PM Cũ)"
        elif self.view_mode == "source" and not dest_path:
            dest_empty_msg = "Đang chỉ xem riêng PM Mới\n(Bấm 'SO SÁNH 2 KHÓA'\nđể tải cả ảnh PM Cũ)"
        else:
            dest_empty_msg = f"KHÔNG TÌM THẤY ẢNH PM CŨ\n{os.path.basename(dest_path) if dest_path else '(Chưa có địa chỉ)'}"

        self.photo_dest_ref, dest_dim = self._render_bytes_to_label(
            dest_bytes,
            self.photo_dest_lbl,
            dest_empty_msg,
            box_sz,
        )
        self.dest_meta_lbl.configure(
            text=(
                f"✅ Có ảnh ({dest_dim})"
                if dest_bytes
                else ("🆕 Chưa có HV ở khóa PM Cũ" if not dest_madk and self.view_mode == "compare" else "❌ Chưa có ảnh PM Cũ")
            ),
            fg="#065f46" if dest_bytes else ("#475569" if not dest_madk and self.view_mode == "compare" else "#be123c"),
        )

        # 3. Đánh giá trực tiếp 2 ảnh và hiển thị Banner Kết Luận nổi bật
        st_code = st.get("status_code") or ""
        detail_msg = st.get("detail_text") or st.get("status_text") or ""

        if st_code == "MATCH":
            self.match_verdict_lbl.configure(
                text=f"✅ {detail_msg}",
                bg="#d1fae5",
                fg="#065f46",
                highlightbackground="#34d399",
            )
            self.src_card.configure(highlightbackground="#34d399")
            self.dest_card.configure(highlightbackground="#34d399")
        elif st_code == "MISMATCH":
            self.match_verdict_lbl.configure(
                text=f"⚠️ {detail_msg}",
                bg="#fee2e2",
                fg="#b91c1c",
                highlightbackground="#f87171",
            )
            self.src_card.configure(highlightbackground="#f59e0b")
            self.dest_card.configure(highlightbackground="#ef4444")
        elif st_code == "NOT_MIGRATED":
            self.match_verdict_lbl.configure(
                text=f"🆕 {detail_msg}",
                bg="#f1f5f9",
                fg="#334155",
                highlightbackground="#94a3b8",
            )
            self.src_card.configure(highlightbackground="#93c5fd")
            self.dest_card.configure(highlightbackground="#cbd5e1")
        else:
            self.match_verdict_lbl.configure(
                text=f"❌ {detail_msg}",
                bg="#fef3c7",
                fg="#92400e",
                highlightbackground="#fbbf24",
            )
            self.src_card.configure(highlightbackground="#93c5fd")
            self.dest_card.configure(highlightbackground="#fca5a5")

    def on_copy_address_to_clipboard(self):
        if not self.selected_student:
            return
        addr = (
            self.selected_student.get("src_path")
            if self.view_mode == "source"
            else (
                self.selected_student.get("dest_path")
                if self.view_mode == "dest"
                else (self.selected_student.get("src_path") or self.selected_student.get("dest_path"))
            )
        )
        if addr:
            self.clipboard_clear()
            self.clipboard_append(str(addr))
            self.append_log(f"Đã copy địa chỉ ảnh vào Clipboard: {addr}")

    # ==================================================================
    # CỬA SỔ LƯỚI SO SÁNH ẢNH CẢ KHÓA (HIỂN THỊ SONG SONG MỚI ↔ CŨ)
    # ==================================================================
    def on_open_gallery_modal(self):
        if not self.filtered_students:
            messagebox.showinfo(
                "Chưa có danh sách học viên",
                "Vui lòng bấm '🔍 SO SÁNH ẢNH 2 PHẦN MỀM' hoặc 'Xem riêng' trước để mở Lưới Ảnh.",
            )
            return

        win = tk.Toplevel(self)
        win.title(f"Lưới So Sánh Ảnh Học Viên — {self.preview_title_lbl.cget('text')}")
        win.geometry("1320x840")
        win.configure(bg="#0f172a")
        try:
            win.state("zoomed")
        except Exception:
            pass

        is_compare_gallery = self.view_mode == "compare"
        page_size = 20 if is_compare_gallery else 35
        total_items = len(self.filtered_students)
        total_pages = max(1, (total_items + page_size - 1) // page_size)
        cur_page_var = tk.IntVar(value=0)
        win._thumb_refs = []  # type: ignore

        top_bar = tk.Frame(win, bg="#1e293b", padx=14, pady=10)
        top_bar.pack(fill="x")

        tk.Label(
            top_bar,
            text=f"🖼 LƯỚI SO SÁNH ẢNH HỌC VIÊN ({self.preview_title_lbl.cget('text')}) — {total_items} học viên",
            bg="#1e293b",
            fg="#ffffff",
            font=("Segoe UI", 11, "bold"),
        ).pack(side="left")

        nav_box = tk.Frame(top_bar, bg="#1e293b")
        nav_box.pack(side="right")

        page_lbl = tk.Label(
            nav_box,
            text=f"Trang 1/{total_pages}",
            bg="#1e293b",
            fg="#38bdf8",
            font=("Segoe UI", 10, "bold"),
            padx=10,
        )

        canvas_wrap = tk.Frame(win, bg="#0f172a")
        canvas_wrap.pack(fill="both", expand=True, padx=10, pady=8)

        canvas = tk.Canvas(canvas_wrap, bg="#0f172a", highlightthickness=0)
        v_scroll = ttk.Scrollbar(canvas_wrap, orient="vertical", command=canvas.yview)
        grid_frame = tk.Frame(canvas, bg="#0f172a")

        grid_frame.bind(
            "<Configure>",
            lambda _e: canvas.configure(scrollregion=canvas.bbox("all")),
        )
        canvas.create_window((0, 0), window=grid_frame, anchor="nw")
        canvas.configure(yscrollcommand=v_scroll.set)

        canvas.pack(side="left", fill="both", expand=True)
        v_scroll.pack(side="right", fill="y")

        def render_page(page_idx: int):
            page_idx = max(0, min(total_pages - 1, page_idx))
            cur_page_var.set(page_idx)
            page_lbl.configure(text=f"Trang {page_idx + 1} / {total_pages}")

            for child in grid_frame.winfo_children():
                child.destroy()
            win._thumb_refs = []  # type: ignore

            start_i = page_idx * page_size
            end_i = min(total_items, start_i + page_size)
            slice_students = self.filtered_students[start_i:end_i]

            cols_per_row = 4 if is_compare_gallery else 5
            for c_i in range(cols_per_row):
                grid_frame.columnconfigure(c_i, weight=1)

            for i, st in enumerate(slice_students):
                abs_idx = start_i + i
                r_idx = i // cols_per_row
                c_idx = i % cols_per_row

                st_code = st.get("status_code") or ""
                border_col = "#10b981" if st_code == "MATCH" else ("#f59e0b" if st_code == "MISMATCH" else "#ef4444")

                card = tk.Frame(
                    grid_frame,
                    bg="#1e293b",
                    padx=8,
                    pady=8,
                    highlightthickness=2,
                    highlightbackground=border_col,
                    cursor="hand2",
                )
                card.grid(row=r_idx, column=c_idx, padx=6, pady=6, sticky="nsew")

                name_lbl = tk.Label(
                    card,
                    text=f"{abs_idx + 1}. {st.get('HoVaTen')}",
                    bg="#1e293b",
                    fg="#ffffff",
                    font=("Segoe UI", 9, "bold"),
                    wraplength=260 if is_compare_gallery else 180,
                )
                name_lbl.pack(pady=(0, 4))

                if is_compare_gallery:
                    pair_box = tk.Frame(card, bg="#1e293b")
                    pair_box.pack(pady=(0, 4))

                    # Ảnh PM Mới bên trái
                    s_col = tk.Frame(pair_box, bg="#0f172a", padx=2, pady=2)
                    s_col.pack(side="left", padx=2)
                    tk.Label(s_col, text="🟦 PM Mới", bg="#1e3a8a", fg="#ffffff", font=("Segoe UI", 7, "bold")).pack(
                        fill="x"
                    )
                    lbl_s = tk.Label(
                        s_col, bg="#0f172a", fg="#94a3b8", font=("Segoe UI", 7), width=14, height=7, text="Thiếu"
                    )
                    lbl_s.pack()
                    raw_s = read_student_image_bytes(str(st.get("src_path") or ""))
                    if raw_s:
                        tk_s, _ = self._render_bytes_to_label(raw_s, lbl_s, "Thiếu", (115, 150))
                        if tk_s:
                            win._thumb_refs.append(tk_s)  # type: ignore

                    # Ảnh PM Cũ bên phải
                    d_col = tk.Frame(pair_box, bg="#0f172a", padx=2, pady=2)
                    d_col.pack(side="left", padx=2)
                    tk.Label(d_col, text="🟩 PM Cũ", bg="#065f46", fg="#ffffff", font=("Segoe UI", 7, "bold")).pack(
                        fill="x"
                    )
                    lbl_d = tk.Label(
                        d_col, bg="#0f172a", fg="#94a3b8", font=("Segoe UI", 7), width=14, height=7, text="Thiếu"
                    )
                    lbl_d.pack()
                    raw_d = read_student_image_bytes(str(st.get("dest_path") or ""))
                    if raw_d:
                        tk_d, _ = self._render_bytes_to_label(raw_d, lbl_d, "Thiếu", (115, 150))
                        if tk_d:
                            win._thumb_refs.append(tk_d)  # type: ignore
                else:
                    addr = (
                        st.get("dest_path")
                        if self.view_mode == "dest"
                        else (st.get("src_path") or st.get("dest_path"))
                    )
                    raw_b = read_student_image_bytes(str(addr or "")) if addr else None
                    img_lbl = tk.Label(
                        card,
                        bg="#0f172a",
                        fg="#94a3b8",
                        font=("Segoe UI", 8, "bold"),
                        width=18,
                        height=9,
                        text="Chưa có ảnh",
                    )
                    img_lbl.pack(pady=(0, 4))
                    if raw_b:
                        tk_img, _ = self._render_bytes_to_label(raw_b, img_lbl, "Chưa có ảnh", (145, 190))
                        if tk_img:
                            win._thumb_refs.append(tk_img)  # type: ignore

                status_badge = tk.Label(
                    card,
                    text=str(st.get("status_text") or ""),
                    bg="#065f46" if st_code == "MATCH" else ("#92400e" if st_code == "MISMATCH" else "#9f1239"),
                    fg="#ffffff",
                    font=("Segoe UI", 8, "bold"),
                    padx=6,
                    pady=2,
                )
                status_badge.pack(fill="x", pady=(2, 0))

                def _on_pick(idx_to_select=abs_idx):
                    iid = str(idx_to_select)
                    self.student_tree.selection_set(iid)
                    self.student_tree.see(iid)
                    self.on_select_student_row()
                    self.on_open_zoom_modal()

                card.bind("<Button-1>", lambda _e, idx_val=abs_idx: _on_pick(idx_val))
                name_lbl.bind("<Button-1>", lambda _e, idx_val=abs_idx: _on_pick(idx_val))
                status_badge.bind("<Button-1>", lambda _e, idx_val=abs_idx: _on_pick(idx_val))

            canvas.yview_moveto(0.0)

        ttk.Button(
            nav_box,
            text="◀ Trang trước",
            command=lambda: render_page(cur_page_var.get() - 1),
        ).pack(side="left", padx=4)
        page_lbl.pack(side="left", padx=6)
        ttk.Button(
            nav_box,
            text="Trang tiếp ▶",
            command=lambda: render_page(cur_page_var.get() + 1),
        ).pack(side="left", padx=4)

        render_page(0)

    def on_open_zoom_modal(self):
        if not self.selected_student:
            messagebox.showinfo("Chưa chọn học viên", "Vui lòng chọn 1 học viên để phóng to hình ảnh.")
            return

        st = self.selected_student
        win = tk.Toplevel(self)
        win.title(f"So Sánh Chi Tiết Ảnh: {st.get('HoVaTen')} - CCCD: {st.get('cccd')}")
        win.geometry("1280x800")
        win.configure(bg="#0f172a")
        try:
            win.state("zoomed")
        except Exception:
            pass

        hdr = tk.Label(
            win,
            text=f"{st.get('HoVaTen')}   •   CCCD: {st.get('cccd')}   •   Mã ĐK: {st.get('MaDK')}   •   {st.get('status_text')}",
            bg="#1e293b",
            fg="#ffffff",
            font=("Segoe UI", 12, "bold"),
            pady=10,
        )
        hdr.pack(fill="x")

        body = tk.Frame(win, bg="#0f172a", padx=12, pady=10)
        body.pack(fill="both", expand=True)
        body.columnconfigure(0, weight=1, uniform="zoom_cols")
        body.columnconfigure(1, weight=1, uniform="zoom_cols")
        body.columnconfigure(2, weight=1, uniform="zoom_cols")
        body.rowconfigure(0, weight=1)

        left_box = tk.Frame(body, bg="#1e293b", padx=10, pady=10)
        left_box.grid(row=0, column=0, sticky="nsew", padx=(0, 6))
        tk.Label(
            left_box,
            text=f"🟦 1. ẢNH PM MỚI\n{st.get('src_path') or 'Chưa có địa chỉ'}",
            bg="#1d4ed8",
            fg="#ffffff",
            font=("Segoe UI", 9, "bold"),
            pady=5,
        ).pack(fill="x", pady=(0, 8))
        lbl_a = tk.Label(left_box, bg="#0f172a", fg="#94a3b8")
        lbl_a.pack(expand=True)

        mid_box = tk.Frame(body, bg="#1e293b", padx=10, pady=10)
        mid_box.grid(row=0, column=1, sticky="nsew", padx=6)
        tk.Label(
            mid_box,
            text=f"🟩 2. ẢNH PM CŨ\n{st.get('dest_path') or 'Chưa có địa chỉ'}",
            bg="#047857",
            fg="#ffffff",
            font=("Segoe UI", 9, "bold"),
            pady=5,
        ).pack(fill="x", pady=(0, 8))
        lbl_b = tk.Label(mid_box, bg="#0f172a", fg="#94a3b8")
        lbl_b.pack(expand=True)

        right_box = tk.Frame(body, bg="#1e293b", padx=10, pady=10)
        right_box.grid(row=0, column=2, sticky="nsew", padx=(6, 0))
        tk.Label(
            right_box,
            text="🔬 3. BẢN ĐỒ SOI ĐIỂM KHÁC BIỆT\n(Vùng màu ĐỎ = Điểm ảnh lệch giữa 2 phần mềm)",
            bg="#5b21b6",
            fg="#ffffff",
            font=("Segoe UI", 9, "bold"),
            pady=5,
        ).pack(fill="x", pady=(0, 8))
        lbl_diff = tk.Label(right_box, bg="#0f172a", fg="#94a3b8")
        lbl_diff.pack(expand=True)

        img_a, _ = self._render_bytes_to_label(
            self.current_src_bytes, lbl_a, "Không có ảnh PM Mới", (360, 470)
        )
        img_b, _ = self._render_bytes_to_label(
            self.current_dest_bytes, lbl_b, "Không có ảnh PM Cũ", (360, 470)
        )
        img_diff, diff_msg = self._render_diff_heatmap_to_label(
            self.current_src_bytes, self.current_dest_bytes, lbl_diff, (360, 470)
        )
        tk.Label(
            right_box,
            text=diff_msg,
            bg="#1e293b",
            fg="#e2e8f0",
            font=("Segoe UI", 9, "bold"),
            pady=4,
        ).pack(side="bottom")

        win._img_a = img_a  # type: ignore
        win._img_b = img_b  # type: ignore
        win._img_diff = img_diff  # type: ignore

    # ==================================================================
    # ĐỒNG BỘ / COPY ẢNH TRỰC TIẾP GIỮA ĐỊA CHỈ PM MỚI & PM CŨ
    # ==================================================================
    def on_copy_single_student_image(self):
        if not self.selected_student:
            messagebox.showinfo("Chưa chọn học viên", "Vui lòng chọn 1 học viên trong bảng trước.")
            return

        st = self.selected_student
        dest_path = str(st.get("dest_path") or "").strip()
        src_path = str(st.get("src_path") or "").strip()
        dest_madk = str(st.get("dest_MaDK") or "").strip()

        if not dest_madk or not dest_path:
            messagebox.showwarning(
                "Học viên chưa có ở khóa PM Cũ",
                "Học viên này (CCCD: "
                + str(st.get("cccd") or "")
                + ") chưa có hồ sơ trong khóa PM Cũ đang chọn.\n\n"
                "Vui lòng kiểm tra lại đúng cặp khóa hoặc chạy 'Chuyển Dữ Liệu' sang PM Cũ trước khi copy ảnh.",
            )
            return

        srv = self._get_service()
        res = srv.copy_single_image_to_dest(
            src_address=src_path,
            dest_path=dest_path,
            dest_madk=dest_madk,
            update_db=True,
        )
        if not res.get("success"):
            messagebox.showwarning("Không thể copy ảnh", res.get("message", "Lỗi không xác định"))
            return

        st["dest_file_exists"] = True
        st["dest_size_kb"] = res.get("size_kb", 0.0)
        st["status_code"] = "MATCH"
        st["status_text"] = "✅ Đã có & Khớp 100%"

        self._apply_student_filter()
        self.append_log(f"Đã copy ảnh cho HV [{st.get('HoVaTen')}] vào: {dest_path}")
        messagebox.showinfo("Thành công", f"Đã copy ảnh sang địa chỉ PM Cũ:\n{dest_path}")

    def on_open_specific_folder(self, is_source: bool):
        if not self.selected_student:
            messagebox.showinfo("Chưa chọn học viên", "Vui lòng chọn 1 học viên trước.")
            return
        target_p = (
            self.selected_student.get("src_path")
            if is_source
            else self.selected_student.get("dest_path")
        )
        if target_p:
            p_str = str(target_p).strip()
            if is_http_address(p_str):
                import webbrowser

                webbrowser.open(p_str)
                return
            if os.path.isfile(p_str):
                subprocess.Popen(["explorer", "/select,", os.path.normpath(p_str)])
                return
            folder = os.path.dirname(p_str)
            if folder and os.path.isdir(folder):
                os.startfile(os.path.normpath(folder))
                return
        loai = "PM Mới" if is_source else "PM Cũ"
        messagebox.showinfo("Thông báo", f"Địa chỉ ảnh bên {loai} chưa tồn tại trên ổ đĩa:\n{target_p or '(Trống)'}")

    def on_sync_missing_images(self):
        if not self.preview_students or self.view_mode != "compare":
            messagebox.showinfo(
                "Hướng dẫn",
                "Vui lòng bấm '🔍 ĐỐI CHIẾU 2 BÊN' trước để xác định các hồ sơ thiếu ảnh.",
            )
            return

        missing_list = [
            r for r in self.preview_students if r.get("status_code") in ("MISSING_DEST", "MISMATCH")
        ]
        if not missing_list:
            messagebox.showinfo("Đã đầy đủ", "Tất cả hồ sơ đã có file ảnh khớp 100% bên PM Cũ!")
            return

        overwrite = messagebox.askyesno(
            "Đồng bộ File Ảnh sang PM Cũ",
            f"Tìm thấy {len(missing_list)} hồ sơ bị thiếu ảnh hoặc khác ảnh ở PM Cũ.\n\n"
            f"Bạn có muốn tự động tạo thư mục và Copy toàn bộ ảnh từ địa chỉ ảnh PM Mới "
            f"sang địa chỉ ảnh PM Cũ không?",
        )
        if not overwrite:
            return

        def worker():
            srv = self._get_service()
            res = srv.sync_images_to_dest_disk(
                self.preview_students,
                overwrite_mismatch=True,
                update_db_paths=True,
            )
            self.after(0, lambda: self._after_sync_images(res))

        threading.Thread(target=worker, daemon=True).start()

    def _after_sync_images(self, res: Dict[str, Any]):
        self.append_log(res.get("message", ""))
        for err in res.get("errors") or []:
            self.append_log(f"  • {err}")
        messagebox.showinfo("Kết quả đồng bộ ảnh", res.get("message", ""))
        self.on_compare_images()

    # ==================================================================
    # XUẤT ZIP, XUẤT EXCEL & CHUYỂN ĐỔI DỮ LIỆU
    # ==================================================================
    def on_export_zip(self):
        if not self.preview_students:
            messagebox.showwarning("Chưa có dữ liệu", "Vui lòng bấm Xem hoặc Đối chiếu khóa học trước.")
            return

        out_path = filedialog.asksaveasfilename(
            title="Lưu file ZIP ảnh học viên",
            initialfile=f"images_{self.preview_course_id}.zip",
            defaultextension=".zip",
            filetypes=[("ZIP Archive", "*.zip")],
        )
        if not out_path:
            return

        try:
            srv = self._get_service()
            count = srv.export_images_zip(self.preview_course_id, self.preview_students, out_path)
            self.append_log(f"Đã xuất {count} ảnh vào file ZIP: {out_path}")
            messagebox.showinfo("Xuất ZIP thành công", f"Đã đóng gói {count} ảnh học viên vào:\n{out_path}")
        except Exception as e:
            messagebox.showerror("Lỗi tạo ZIP", str(e))

    def on_export_excel(self):
        if not self.preview_students:
            messagebox.showwarning("Chưa có dữ liệu", "Vui lòng bấm Xem hoặc Đối chiếu khóa học trước.")
            return

        out_path = filedialog.asksaveasfilename(
            title="Lưu file Excel danh sách học viên kèm ảnh",
            initialfile=f"DanhSach_{self.preview_course_id}.xlsx",
            defaultextension=".xlsx",
            filetypes=[("Excel Workbook", "*.xlsx")],
        )
        if not out_path:
            return

        try:
            srv = self._get_service()
            srv.export_excel_with_images(self.preview_course_id, self.preview_students, out_path)
            self.append_log(f"Đã xuất file Excel kèm ảnh: {out_path}")
            messagebox.showinfo("Xuất Excel thành công", f"Đã lưu file Excel tại:\n{out_path}")
        except Exception as e:
            messagebox.showerror("Lỗi xuất Excel", str(e))

    def on_run_migration(self):
        pairs = [
            (extract_course_code(m["oldCourse"]), extract_course_code(m["newCourse"]))
            for m in self.mappings
            if extract_course_code(m["oldCourse"]) and extract_course_code(m["newCourse"])
        ]
        if not pairs:
            messagebox.showwarning("Thiếu thông tin", "Vui lòng thêm ít nhất 1 cặp Mã Khóa Nguồn và Mã Khóa Đích.")
            return

        mode_label = "Ô TÔ (GPLX_CDB_CSDT_OTO)" if self.mode_var.get() == "oto" else "MÔ TÔ (GPLX_CDB_CSDT_MOTO)"
        confirm = messagebox.askyesno(
            "Xác nhận chuyển đổi dữ liệu",
            f"Chuyển dữ liệu từ [{mode_label}] sang CSDL chính [gplx_csdt] "
            f"và tự động kết nối địa chỉ ảnh để copy ảnh cho {len(pairs)} cặp khóa học?\n\n"
            f"Bạn có chắc chắn muốn thực hiện không?",
        )
        if not confirm:
            return

        self.btn_run_migrate.configure(state="disabled", text="⏳ Đang chuyển dữ liệu...")

        def worker():
            srv = self._get_service()
            res = srv.run_migration(
                pairs,
                mode=self.mode_var.get(),
                log_callback=lambda m: self.after(0, lambda: self.append_log(m)),
            )
            self.after(0, lambda: self._after_migration(res))

        threading.Thread(target=worker, daemon=True).start()

    def _after_migration(self, res: Dict[str, Any]):
        self.btn_run_migrate.configure(state="normal", text="🚀 CHUYỂN DỮ LIỆU & COPY ẢNH SANG PM CŨ")
        msg = res.get("message", "")
        self.append_log(msg)
        for err in res.get("errors") or []:
            self.append_log(f"  • {err}")

        self._save_persisted_app_state()
        self._refresh_history_tab()
        self.on_load_both_course_lists()
        if res.get("success"):
            messagebox.showinfo("Kết quả chuyển đổi", msg)
        else:
            messagebox.showerror("Lỗi chuyển đổi", msg)

    # ==================================================================
    # SỰ KIỆN TAB 3: 3 CÔNG CỤ HẬU XỬ LÝ
    # ==================================================================
    def on_refresh_course_states(self):
        course = extract_course_code(self.util_course_var.get())
        self.util_course_var.set(course)
        if not course:
            return

        def worker():
            srv = self._get_service()
            states = srv.get_course_states(course)
            self.after(0, lambda: self._render_course_states(states))

        threading.Thread(target=worker, daemon=True).start()

    def _render_course_states(self, states: List[Dict[str, Any]]):
        for item in self.state_tree.get_children():
            self.state_tree.delete(item)
        for s in states:
            st_code = s["state"]
            desc = STATE_LABELS.get(st_code, "Khác")
            self.state_tree.insert("", "end", values=(st_code, desc, f"{s['count']} HV"))
        self._autofit_tree_columns(self.state_tree)

    def on_change_madk(self):
        course = extract_course_code(self.util_course_var.get())
        self.util_course_var.set(course)
        if not course:
            messagebox.showwarning("Chưa chọn khóa", "Vui lòng chọn hoặc nhập Mã Khóa Đích.")
            return
        if not messagebox.askyesno(
            "Xác nhận đổi Mã ĐK & Tên ảnh",
            f"Hệ thống sẽ đổi Mã ĐK, cập nhật đường dẫn DuongDanAnh và đổi tên file ảnh khớp với Mã ĐK mới cho toàn bộ học viên khóa [{course}] trên CSDL chính.\n\nBạn có chắc chắn muốn thực hiện?",
        ):
            return

        def worker():
            srv = self._get_service()
            res = srv.change_madk(course)
            self.after(0, lambda: self._handle_util_result(res))

        threading.Thread(target=worker, daemon=True).start()

    def on_update_from_excel(self):
        excel_path = filedialog.askopenfilename(
            title="Chọn file Excel cập nhật Tốt nghiệp",
            filetypes=[("Excel Files", "*.xlsx")],
        )
        if not excel_path:
            return
        if not messagebox.askyesno(
            "Xác nhận cập nhật từ Excel",
            f"Dữ liệu Tốt nghiệp từ file:\n{excel_path}\nsẽ được ghi vào CSDL chính (gplx_csdt).\n\nBạn có chắc chắn tiếp tục?",
        ):
            return

        def worker():
            srv = self._get_service()
            res = srv.update_from_excel(excel_path)
            self.after(0, lambda: self._handle_util_result(res))

        threading.Thread(target=worker, daemon=True).start()

    def on_update_state(self):
        course = extract_course_code(self.util_course_var.get())
        self.util_course_var.set(course)
        cur_st = self.from_state_var.get().strip()
        new_st = self.to_state_var.get().strip()
        if not course:
            messagebox.showwarning("Chưa chọn khóa", "Vui lòng chọn hoặc nhập Mã Khóa Đích.")
            return
        if not messagebox.askyesno(
            "Xác nhận đổi trạng thái",
            f"Đổi trạng thái hồ sơ khóa [{course}] từ [{cur_st}] sang [{new_st}]?",
        ):
            return

        def worker():
            srv = self._get_service()
            res = srv.update_state(course, cur_st, new_st)
            self.after(0, lambda: self._handle_util_result(res, refresh_states=True))

        threading.Thread(target=worker, daemon=True).start()

    def _handle_util_result(self, res: Dict[str, Any], refresh_states: bool = False):
        msg = res.get("message", "")
        self.append_log(msg)
        for err in res.get("errors") or []:
            self.append_log(f"  • {err}")
        if refresh_states:
            self.on_refresh_course_states()
        self._refresh_history_tab()
        self.on_load_both_course_lists()
        if res.get("success"):
            messagebox.showinfo("Hoàn tất", msg)
        else:
            messagebox.showerror("Lỗi", msg)

    # ==================================================================
    # SỰ KIỆN TAB 4: QUẢN LÝ LỊCH SỬ & DỮ LIỆU ĐÃ CHUYỂN
    # ==================================================================
    def _refresh_history_tab(self):
        if not hasattr(self, "history_tree"):
            return
        for item in self.history_tree.get_children():
            self.history_tree.delete(item)

        srv = self._get_service()
        self.history_records = srv.load_migration_history()

        for idx, rec in enumerate(self.history_records, 1):
            mode_txt = "🚗 Ô tô" if rec.get("mode") == "oto" else "🏍️ Mô tô"
            summary = (
                f"Mới: {rec.get('new_count', 0)} | "
                f"Cập nhật: {rec.get('updated_count', 0)} | "
                f"Ảnh: {rec.get('copied_img_count', 0)}"
            )
            if rec.get("madk_changed"):
                madk_txt = f"✅ Đã đổi ({rec.get('madk_changed_at', '')})"
                tag = "MADK_DONE"
            else:
                madk_txt = "⏳ Chưa đổi Mã ĐK"
                tag = "MADK_PENDING"

            self.history_tree.insert(
                "",
                "end",
                iid=str(idx - 1),
                tags=(tag,),
                values=(
                    idx,
                    rec.get("migrated_at") or "",
                    mode_txt,
                    rec.get("old_course") or "",
                    rec.get("new_course") or "",
                    f"{rec.get('total_students', 0)} HV",
                    summary,
                    madk_txt,
                ),
            )
        self._autofit_tree_columns(self.history_tree)

        if self.history_records:
            self.history_tree.selection_set("0")
            self.on_select_history_row()
        else:
            self.selected_history_meta = None
            self.history_students = []
            self.history_detail_title_lbl.configure(text="Chưa có lịch sử khóa học nào được lưu")
            self._render_history_students_tree()

    def on_select_history_row(self, _event=None):
        sel = self.history_tree.selection()
        if not sel:
            return
        idx = int(sel[0])
        if idx < 0 or idx >= len(self.history_records):
            return

        meta = self.history_records[idx]
        self.selected_history_meta = meta
        srv = self._get_service()
        self.history_students = srv.load_migrated_course_students(meta.get("record_id", ""))
        self.history_detail_title_lbl.configure(
            text=f"Khóa: {meta.get('old_course')} ➔ {meta.get('new_course')} ({len(self.history_students)} HV)"
        )
        self._render_history_students_tree()

    def _render_history_students_tree(self):
        if not hasattr(self, "history_students_tree"):
            return
        for item in self.history_students_tree.get_children():
            self.history_students_tree.delete(item)

        q = self.history_student_search_var.get().strip().lower()
        for idx, s in enumerate(self.history_students, 1):
            if q:
                if (
                    q not in str(s.get("HoVaTen") or "").lower()
                    and q not in str(s.get("cccd") or "").lower()
                    and q not in str(s.get("old_MaDK") or "").lower()
                    and q not in str(s.get("new_MaDK") or "").lower()
                ):
                    continue
            self.history_students_tree.insert(
                "",
                "end",
                values=(
                    s.get("stt", idx),
                    s.get("HoVaTen") or "",
                    s.get("cccd") or "",
                    s.get("dob") or "",
                    s.get("hang") or "",
                    s.get("old_MaDK") or "",
                    s.get("new_MaDK") or "",
                    s.get("action") or "",
                    s.get("dest_path") or "",
                ),
            )
        self._autofit_tree_columns(self.history_students_tree)

    def on_manual_save_current_pair_to_history(self):
        old_c = extract_course_code(self.old_course_var.get())
        new_c = extract_course_code(self.new_course_var.get())
        self.old_course_var.set(old_c)
        self.new_course_var.set(new_c)
        if not old_c or not new_c:
            messagebox.showwarning("Thiếu mã khóa", "Vui lòng chọn cả Mã Khóa Nguồn và Mã Khóa Đích.")
            return

        self.append_log(f"Đang quét và lưu cặp khóa [{old_c} ➔ {new_c}] vào Lịch sử...")

        def worker():
            srv = self._get_service()
            try:
                res = srv.snapshot_existing_course_pair(old_c, new_c, mode=self.mode_var.get())
                self.after(0, lambda: self._after_manual_save_history(res))
            except Exception as e:
                self.after(0, lambda: messagebox.showerror("Lỗi lưu lịch sử", str(e)))

        threading.Thread(target=worker, daemon=True).start()

    def _after_manual_save_history(self, res: Dict[str, Any]):
        msg = res.get("message", "")
        self.append_log(msg)
        self._refresh_history_tab()
        self.on_load_both_course_lists()
        if res.get("success"):
            self.notebook.select(self.tab_saved_history)
            messagebox.showinfo("Đã lưu dữ liệu đã chuyển", msg)
        else:
            messagebox.showwarning("Không thể lưu", msg)

    def on_jump_from_history_to_images(self):
        if not self.selected_history_meta:
            messagebox.showinfo("Chưa chọn khóa", "Vui lòng chọn 1 dòng khóa học trong bảng lịch sử.")
            return
        old_c = self.selected_history_meta.get("old_course", "")
        new_c = self.selected_history_meta.get("new_course", "")
        if old_c and new_c:
            self.old_course_var.set(old_c)
            self.new_course_var.set(new_c)
            self.util_course_var.set(new_c)
            self.notebook.select(self.tab_image_viewer)
            self.on_compare_images()

    def on_export_history_excel(self):
        if not self.selected_history_meta or not self.history_students:
            messagebox.showwarning("Chưa có dữ liệu", "Vui lòng chọn 1 khóa học đã chuyển có dữ liệu học viên.")
            return

        old_c = self.selected_history_meta.get("old_course", "Src")
        new_c = self.selected_history_meta.get("new_course", "Dest")
        out_path = filedialog.asksaveasfilename(
            title="Xuất file Excel Dữ liệu Hồ sơ Đã Chuyển",
            initialfile=f"DuLieuDaChuyen_{old_c}_sang_{new_c}.xlsx",
            defaultextension=".xlsx",
            filetypes=[("Excel Workbook", "*.xlsx")],
        )
        if not out_path:
            return

        try:
            srv = self._get_service()
            srv.export_migrated_record_excel(self.selected_history_meta, self.history_students, out_path)
            self.append_log(f"Đã xuất file Excel dữ liệu đã chuyển: {out_path}")
            messagebox.showinfo("Xuất Excel thành công", f"Đã lưu bảng đối chiếu dữ liệu đã chuyển tại:\n{out_path}")
        except Exception as e:
            messagebox.showerror("Lỗi xuất Excel", str(e))

    def on_open_history_folder(self):
        srv = self._get_service()
        if os.path.isdir(srv.migrated_records_dir):
            os.startfile(os.path.normpath(srv.migrated_records_dir))

    def on_delete_history_record(self):
        if not self.selected_history_meta:
            return
        rec_id = self.selected_history_meta.get("record_id", "")
        old_c = self.selected_history_meta.get("old_course", "")
        new_c = self.selected_history_meta.get("new_course", "")
        if not messagebox.askyesno(
            "Xóa bản ghi lịch sử",
            f"Xóa bản lưu lịch sử của cặp khóa [{old_c} ➔ {new_c}]?\n"
            f"(Không ảnh hưởng dữ liệu trong SQL Server).",
        ):
            return
        srv = self._get_service()
        srv.delete_migration_record(rec_id)
        self._refresh_history_tab()
        self.on_load_both_course_lists()


if __name__ == "__main__":
    app = MigrateDesktopApp()
    app.mainloop()
