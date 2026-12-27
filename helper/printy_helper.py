"""Local Printability lights and voice bridge for Windows."""
import base64
import ctypes
from ctypes import wintypes
import json
import os
from pathlib import Path
import re
import secrets
import sys
import threading
import time
import urllib.request
import urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

API_URL = 'https://api.x.ai/v1/realtime/client_secrets'
PORT = 8765
LOCK = threading.Lock()
ANALYSIS_LOCK = threading.Lock()
CONFIG = {'xai_key': '', 'extension_id': '', 'token': secrets.token_urlsafe(32), 'booth_demo': False}
CONFIG_PATH = Path(os.environ.get('LOCALAPPDATA', str(Path.home()))) / 'Printy' / 'connection.json' # Preserve existing connection settings
sys.path.insert(0, str(Path(__file__).resolve().parent))
from hardware_bridge import HardwareBridge
HARDWARE = HardwareBridge()

# Local simulators pair with a code. The optional booth shortcut is restricted
# to the documented loopback server.
BOOTH_ORIGINS = {'http://127.0.0.1:8000', 'http://localhost:8000'}


def is_demo_origin(origin):
    return bool(origin and re.fullmatch(r'https?://(?:127\.0\.0\.1|localhost)(?::\d+)?', origin))


def protect(value, decrypt=False):
    """Windows DPAPI binds the key/config to the signed-in Windows account."""
    if os.name != 'nt':
        raise RuntimeError('This GUI helper currently supports Windows only.')
    class Blob(ctypes.Structure):
        _fields_ = [('size', wintypes.DWORD), ('data', ctypes.POINTER(ctypes.c_byte))]
    buf = ctypes.create_string_buffer(value)
    src = Blob(len(value), ctypes.cast(buf, ctypes.POINTER(ctypes.c_byte)))
    dst = Blob()
    fn = ctypes.windll.crypt32.CryptUnprotectData if decrypt else ctypes.windll.crypt32.CryptProtectData
    if not fn(ctypes.byref(src), None, None, None, None, 1, ctypes.byref(dst)):
        raise RuntimeError('Windows could not protect the saved connection.')
    try:
        return ctypes.string_at(dst.data, dst.size)
    finally:
        ctypes.windll.kernel32.LocalFree(dst.data)


def load_config():
    if CONFIG_PATH.exists():
        saved = json.loads(protect(base64.b64decode(CONFIG_PATH.read_bytes()), True))
        for k in CONFIG:
            if k not in saved:
                continue
            if k == 'booth_demo':
                CONFIG[k] = bool(saved[k])
            else:
                CONFIG[k] = str(saved[k])


def save_config():
    with LOCK:
        data = json.dumps(CONFIG).encode()
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = CONFIG_PATH.with_suffix('.tmp')
    tmp.write_bytes(base64.b64encode(protect(data)))
    tmp.replace(CONFIG_PATH)


def voice_token():
    with LOCK: key=CONFIG['xai_key']
    if not key:raise ValueError('Enter your xAI API key in the helper and save.')
    request=urllib.request.Request(API_URL,data=json.dumps({'expires_after':{'seconds':60}}).encode(),headers={'Authorization':f'Bearer {key}','Content-Type':'application/json'},method='POST')
    try:
        with urllib.request.urlopen(request,timeout=20) as response:data=json.load(response)
    except urllib.error.HTTPError as exc:
        raise ValueError('xAI rejected the connection. Check your xAI key, credits and voice API access.') from None
    except (urllib.error.URLError,TimeoutError):raise ValueError('Could not reach xAI. Check your connection.') from None
    token=data.get('value') or (data.get('client_secret') or {}).get('value')
    if not isinstance(token,str) or not token:raise ValueError('xAI returned no voice session token.')
    return {'value':token}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args): pass
    def is_demo_request(self):
        return is_demo_origin(self.headers.get('Origin'))
    def origin_allowed(self):
        origin=self.headers.get('Origin')
        # Demo Origins may CORS to loopback; authorized() still requires token or booth bypass.
        if self.is_demo_request():
            return True
        with LOCK: eid=CONFIG['extension_id']
        return bool(re.fullmatch('[a-p]{32}',eid)) and (origin is None or origin==f'chrome-extension://{eid}')
    def cors_headers(self):
        origin=self.headers.get('Origin')
        if self.origin_allowed() and origin:
            self.send_header('Access-Control-Allow-Origin',origin)
            self.send_header('Vary','Origin')
            if self.headers.get('Access-Control-Request-Private-Network')=='true' or self.is_demo_request():
                self.send_header('Access-Control-Allow-Private-Network','true')
    def reply(self, code, data):
        body=json.dumps(data).encode()
        self.send_response(code)
        self.cors_headers()
        self.send_header('Content-Type','application/json')
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def authorized(self, *, allow_demo=False):
        # Loopback-only: Host must be 127.0.0.1 (never a LAN bind).
        if self.headers.get('Host')!=f'127.0.0.1:{PORT}' or not self.origin_allowed():
            self.reply(403,{'error':'Set the matching extension ID in the Printability helper.'});return False
        if self.is_demo_request() and not allow_demo:
            self.reply(403,{'error':'This helper path is not available to the demo page.'});return False
        auth=self.headers.get('Authorization','')
        with LOCK:
            expected=f"Bearer {CONFIG['token']}"
            booth=bool(CONFIG.get('booth_demo'))
        if allow_demo and booth and self.headers.get('Origin') in BOOTH_ORIGINS:
            return True
        if len(auth) != len(expected) or not secrets.compare_digest(auth, expected):
            hint='Paste the helper connection code in the local simulator.' if self.is_demo_request() else 'The connection code does not match. Copy it from the Printability helper.'
            self.reply(401,{'error':hint});return False
        return True
    def do_OPTIONS(self):
        if not self.headers.get('Origin') or not self.origin_allowed() or self.headers.get('Host')!=f'127.0.0.1:{PORT}':
            self.reply(403,{'error':'Origin not allowed'});return
        self.send_response(204)
        self.cors_headers()
        self.send_header('Access-Control-Allow-Headers','Authorization, Content-Type')
        self.send_header('Access-Control-Allow-Methods','GET, POST, OPTIONS')
        self.end_headers()
    def do_GET(self):
        if self.path!='/health':self.reply(404,{'error':'Not found'});return
        if not self.authorized(allow_demo=True):return
        with LOCK: configured=bool(CONFIG['xai_key']); booth=bool(CONFIG.get('booth_demo'))
        self.reply(200,{'configured':configured,'boothDemo':booth,'hardware':HARDWARE.snapshot()})
    def do_POST(self):
        if self.path=='/hardware':
            if not self.authorized(allow_demo=True):return
            if self.headers.get_content_type()!='application/json':self.reply(415,{'error':'JSON required'});return
            try:
                length=int(self.headers.get('Content-Length','0'))
                if not 0<length<=4096:raise ValueError('Hardware payload too large or empty.')
                self.connection.settimeout(5)
                self.reply(200,{'hardware':HARDWARE.submit(json.loads(self.rfile.read(length)))})
            except (ValueError,TypeError):self.reply(400,{'error':'Invalid hardware request, or another Printability tab is controlling the lights.'})
            return
        if self.path!='/voice-token':self.reply(404,{'error':'Not found'});return
        # Ephemeral xAI client secret for extension or booth demo (localhost helper only).
        # Long-lived key never leaves this process. Demo needs booth checkbox or connection code.
        if not self.authorized(allow_demo=True):return
        if not ANALYSIS_LOCK.acquire(blocking=False):self.reply(429,{'error':'A voice connection is already being created.'});return
        try:self.reply(200,{'session':voice_token()})
        except ValueError as exc:self.reply(400,{'error':str(exc)})
        except Exception:self.reply(500,{'error':'Voice connection failed.'})
        finally:ANALYSIS_LOCK.release()



def build_gui(root, load_error=''):
    import tkinter as tk
    from tkinter import ttk
    from tkinter.font import Font

    bg, panel, hover, line = '#101a23', '#192a38', '#2b4257', '#455b70'
    white, muted, ice = '#f7fbff', '#c2d0dd', '#bbdefb'
    root.title('Printability · Local helper')
    root.configure(background=bg)
    style = ttk.Style(root)
    style.theme_use('clam')
    style.configure('.', font=('Segoe UI', 10), background=panel, foreground=white,
                    bordercolor=line, lightcolor=line, darkcolor=line, focuscolor=ice)
    style.configure('Title.TLabel', background=bg, font=('Segoe UI', 19))
    style.configure('Summary.TLabel', background=bg, foreground=ice)
    style.configure('Body.TLabel', foreground=muted)
    style.configure('Heading.TLabel', font=('Segoe UI', 12, 'bold'))
    style.configure('Status.TLabel', foreground=ice)
    style.configure('TNotebook', background=bg)
    style.configure('TNotebook.Tab', padding=(15, 9), background=bg, foreground=muted)
    style.map('TNotebook.Tab', background=[('selected', panel), ('active', hover)],
              foreground=[('selected', white)])
    style.configure('TButton', padding=(10, 7), background=hover)
    style.map('TButton', background=[('disabled', panel), ('active', line)],
              foreground=[('disabled', '#869bae')])
    style.configure('Primary.TButton', background=ice, foreground=bg, focuscolor=bg)
    style.map('Primary.TButton', background=[('disabled', panel), ('active', white)])
    style.configure('TCheckbutton', padding=4, indicatorbackground=bg, indicatorforeground=ice)
    style.map('TCheckbutton', background=[('active', hover)])
    for name in ('TEntry', 'TCombobox'):
        style.configure(name, fieldbackground=bg, insertcolor=white, arrowcolor=ice, padding=8)
        style.map(name, fieldbackground=[('readonly', bg)],
                  foreground=[('readonly', white)], bordercolor=[('focus', ice)])
    root.option_add('*TCombobox*Listbox.background', bg)
    root.option_add('*TCombobox*Listbox.foreground', white)
    root.option_add('*TCombobox*Listbox.selectBackground', hover)

    # Respect Windows font scaling and keep all actions reachable on short screens.
    scale = Font(root=root, family='Segoe UI', size=10).metrics('linespace')
    width = min(32 * scale, root.winfo_screenwidth() - 48)
    root.minsize(min(width, 27 * scale), min(400, root.winfo_screenheight() - 100))
    scroll = ttk.Scrollbar(root)
    canvas = tk.Canvas(root, background=bg, highlightthickness=0,
                       yscrollcommand=scroll.set, width=width, height=1)
    scroll.configure(command=canvas.yview)
    scroll.pack(side='right', fill='y')
    canvas.pack(fill='both', expand=True)
    page = tk.Frame(canvas, background=bg, padx=20, pady=18)
    window = canvas.create_window(0, 0, window=page, anchor='nw')
    canvas.bind('<Configure>', lambda e: canvas.itemconfigure(window, width=e.width))
    page.bind('<Configure>', lambda _: canvas.configure(scrollregion=canvas.bbox('all')))

    def wheel(event):
        if not isinstance(event.widget, ttk.Combobox):
            canvas.yview_scroll(-int(event.delta / 120), 'units')

    def show_focus(event):
        if not str(event.widget).startswith(str(page) + '.'):
            return
        top = event.widget.winfo_rooty() - canvas.winfo_rooty()
        overflow = top + event.widget.winfo_height() - canvas.winfo_height()
        if top < 0 or overflow > 0:
            offset = top - 8 if top < 0 else overflow + 8
            canvas.yview_moveto((canvas.canvasy(0) + offset) / page.winfo_height())

    root.bind('<MouseWheel>', wheel)
    root.bind('<FocusIn>', show_focus)
    ttk.Label(page, text='Printability', style='Title.TLabel').pack(anchor='w')
    ttk.Label(page, text='Local helper  /  Keep open for lights and voice',
              style='Summary.TLabel').pack(anchor='w', pady=(2, 18))
    tabs = ttk.Notebook(page)
    tabs.pack(fill='both', expand=True)
    tabs.bind('<<NotebookTabChanged>>', lambda event: canvas.yview_moveto(0))
    pairing, lights, simulator = [ttk.Frame(tabs, padding=18) for _ in range(3)]
    for pane, title in ((pairing, 'Connection'), (lights, 'USB lights'), (simulator, 'Simulator')):
        tabs.add(pane, text=title)

    def label(parent, text, style='Body', gap=6):
        options = {'textvariable': text} if isinstance(text, tk.StringVar) else {'text': text}
        item = ttk.Label(parent, style=style + '.TLabel', wraplength=width - 90,
                         justify='left', **options)
        item.pack(anchor='w', fill='x', pady=(gap, 0))
        item.bind('<Configure>', lambda event: item.configure(wraplength=max(100, event.width - 2)))

    eid = tk.StringVar(value=CONFIG['extension_id'])
    key = tk.StringVar(value=CONFIG['xai_key'])
    status = tk.StringVar(value=load_error or (
        'Connection saved for this Windows account.' if eid.get()
        else 'After saving, paste the connection code into Chrome.'))
    demo_status = tk.StringVar()

    def save():
        extension_id = eid.get().strip()
        if extension_id and not re.fullmatch('[a-p]{32}', extension_id):
            status.set('Check the extension ID. Copy all 32 letters from Connection settings.')
            id_field.focus_set()
            return
        with LOCK:
            CONFIG.update(xai_key=key.get().strip(), extension_id=extension_id)
        try:
            save_config()
            status.set('Saved for this Windows account. Copy the code to pair with Chrome.'
                       if extension_id else 'Saved for the simulator. No Chrome extension paired.')
        except Exception:
            status.set('Changes apply until you close the helper. Windows could not save them.')

    def copy():
        try:
            root.clipboard_clear()
            root.clipboard_append(CONFIG['token'])
            status.set('Code copied. Paste it into Connection settings in Chrome.')
            demo_status.set('Code copied. Paste it into the simulator.')
        except tk.TclError:
            status.set('Clipboard unavailable. Try again.')
            demo_status.set(status.get())

    label(pairing, 'Chrome extension', 'Heading', 0)
    label(pairing, 'Copy the extension ID from Printability’s Connection settings in Chrome. Leave it blank for the local simulator.')
    label(pairing, 'Extension ID', 'Status', 14)
    id_field = ttk.Entry(pairing, textvariable=eid)
    id_field.pack(fill='x', pady=(4, 0))
    label(pairing, 'Voice  /  Optional', 'Heading', 20)
    label(pairing, 'Lights work without a key. Starting voice sends audio and printer details to xAI and can incur charges.')
    label(pairing, 'xAI API key', 'Status', 12)
    key_field = ttk.Entry(pairing, textvariable=key, show='*')
    key_field.pack(fill='x', pady=(4, 0))
    for field in (id_field, key_field):
        field.bind('<Return>', lambda _: save())
    actions = ttk.Frame(pairing)
    actions.pack(anchor='w', pady=(20, 6))
    ttk.Button(actions, text='Save connection', command=save,
               style='Primary.TButton').pack(side='left')
    ttk.Button(actions, text='Copy connection code', command=copy).pack(side='left', padx=8)
    label(pairing, status, 'Status')

    booth = tk.BooleanVar(value=CONFIG['booth_demo'])

    def toggle_booth():
        with LOCK:
            CONFIG['booth_demo'] = booth.get()
        try:
            save_config()
            demo_status.set('Booth access enabled. Turn it off after presenting.'
                            if booth.get() else 'The simulator now requires a connection code.')
        except Exception:
            demo_status.set('This change applies until the helper closes.')

    label(simulator, 'Local simulator', 'Heading', 0)
    label(simulator, 'From the repository folder, run this command in a terminal.')
    command = ttk.Entry(simulator)
    command.insert(0, 'python -m http.server 8000 --bind 127.0.0.1')
    command.configure(state='readonly')
    command.pack(fill='x', pady=(8, 0))
    label(simulator, 'Open http://127.0.0.1:8000/demo/ in your browser. Use the connection code to try the lights or voice.')
    ttk.Button(simulator, text='Copy connection code', command=copy,
               style='Primary.TButton').pack(anchor='w', pady=(12, 0))
    label(simulator, 'Booth access  /  Optional', 'Heading', 20)
    label(simulator, 'Allow pages served on this computer at 127.0.0.1 or localhost on port 8000 to control the lights and request paid voice sessions without a code. Only enable this with a trusted local server.')
    ttk.Checkbutton(simulator, text='Allow access without a code', variable=booth,
                    command=toggle_booth).pack(anchor='w', pady=(10, 0))
    label(simulator, demo_status, 'Status')

    port = tk.StringVar()
    hardware_status = tk.StringVar()
    modules = tk.StringVar()

    def refresh_ports():
        try:
            available = HARDWARE.ports()
        except OSError:
            hardware_status.set('Could not read USB ports. Reconnect the gateway and refresh.')
            return
        ports['values'] = available
        if port.get() not in available:
            port.set(available[0] if available else '')
        connect['state'] = 'normal' if available else 'disabled'
        hardware_status.set('Choose the gateway port and connect.' if available
                            else 'No ports found. Plug in the gateway and refresh.')

    def hardware_state():
        if HARDWARE.serial is None:
            return
        snapshot = HARDWARE.snapshot()
        if not snapshot['connected']:
            hardware_status.set(snapshot['error'] or 'Gateway heartbeat lost. Check the USB cable.')
            modules.set('')
            return
        online = [item for item in snapshot['modules'] if item['online']]
        hardware_status.set(f"Gateway on {snapshot['port']}  /  Modules online: {len(online)}")
        modules.set('\n'.join(
            f"Light {item['id']}   ·   {'Out of service' if item['broken'] else 'Online'}"
            for item in online
        ) or 'Waiting for wireless modules.')

    def connection(active):
        disconnect['state'] = 'normal' if active else 'disabled'
        refresh['state'] = 'disabled' if active else 'normal'
        ports['state'] = 'disabled' if active else 'readonly'
        if active:
            connect['state'] = 'disabled'
            hardware_state()
        else:
            modules.set('')
            refresh_ports()

    def connect_hardware():
        try:
            HARDWARE.connect(port.get())
        except Exception as exc:
            connection(False)
            hardware_status.set(str(exc))
            return
        connection(True)

    def disconnect_hardware():
        HARDWARE.disconnect()
        connection(False)

    def install_usb():
        import subprocess
        from queue import Queue
        install['state'] = 'disabled'
        hardware_status.set('Installing USB support…')
        result = Queue()

        def work():
            try:
                task = subprocess.run(
                    [sys.executable, '-m', 'pip', 'install', '--target',
                     str(Path(__file__).resolve().parent / 'vendor'), 'pyserial==3.5'],
                    capture_output=True, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
                    timeout=120)
                result.put(task.returncode == 0)
            except (OSError, subprocess.SubprocessError):
                result.put(False)

        def check():
            if result.empty():
                root.after(250, check)
            elif result.get():
                install.pack_forget()
                refresh_ports()
            else:
                install['state'] = 'normal'
                hardware_status.set('Install failed. Check your connection and Python pip installation.')

        threading.Thread(target=work, daemon=True).start()
        check()

    label(lights, 'ESP32-S3 gateway', 'Heading', 0)
    label(lights, 'Plug the gateway into USB. Once connected, enable lights in the Printability panel on the printer dashboard.')
    label(lights, 'USB port', 'Status', 14)
    ports = ttk.Combobox(lights, textvariable=port, state='readonly')
    ports.pack(fill='x', pady=(4, 12))
    controls = ttk.Frame(lights)
    controls.pack(anchor='w')
    connect = ttk.Button(controls, text='Connect', command=connect_hardware, style='Primary.TButton')
    connect.pack(side='left')
    disconnect = ttk.Button(controls, text='Disconnect', command=disconnect_hardware)
    disconnect.pack(side='left', padx=8)
    refresh = ttk.Button(controls, text='Refresh ports', command=refresh_ports)
    refresh.pack(side='left')
    label(lights, hardware_status, 'Status', 20)
    label(lights, modules)
    try:
        from serial.tools import list_ports
    except ImportError:
        install = ttk.Button(lights, text='Install USB support', command=install_usb)
        install.pack(anchor='w', pady=8)

    def hardware_tick():
        hardware_state()
        root.after(1000, hardware_tick)

    connection(False)
    hardware_tick()
    root.update_idletasks()
    canvas.configure(height=min(page.winfo_reqheight() + scale * 2, root.winfo_screenheight() - 120))


def run_gui():
    import tkinter as tk
    from tkinter import messagebox
    root = tk.Tk()
    root.withdraw()
    try:
        server = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    except OSError:
        messagebox.showerror('Printability helper',
                             'Port 8765 is in use. If Printability is already open, use that window.')
        root.destroy()
        return
    load_error = ''
    try:
        load_config()
    except Exception:
        load_error = 'Could not open the saved connection. Enter your settings again.'
    build_gui(root, load_error)
    threading.Thread(target=server.serve_forever, daemon=True).start()

    def close():
        HARDWARE.disconnect()
        server.shutdown()
        server.server_close()
        root.destroy()

    root.protocol('WM_DELETE_WINDOW', close)
    root.deiconify()
    root.mainloop()


if __name__ == '__main__':
    run_gui()
