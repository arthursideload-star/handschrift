# Nachgebautes ElevenLabs zum Testen, verbraucht kein Guthaben: python3 probe-server.py <port> [normal|leer|gesperrt] [tempo]
# Spricht mit espeak-ng (apt-get install espeak-ng). Dann: ELEVEN_API=http://127.0.0.1:<port> python3 stimmen.py
import base64, json, subprocess, sys
from http.server import BaseHTTPRequestHandler, HTTPServer
PORT = int(sys.argv[1]); ART = sys.argv[2] if len(sys.argv) > 2 else 'normal'; TEMPO = sys.argv[3] if len(sys.argv) > 3 else '165'

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def sende(self, code, d):
        b = json.dumps(d).encode(); self.send_response(code); self.send_header('content-length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        self.sende(200, {'character_count': 9977 if ART == 'leer' else 0, 'character_limit': 10000, 'next_character_count_reset_unix': 1799040742})
    def do_POST(self):
        roh = self.rfile.read(int(self.headers['content-length']))
        if ART == 'gesperrt': return self.sende(402, {'detail': {'code': 'paid_plan_required', 'message': 'Free users cannot use library voices via the API.'}})
        if 'forced-alignment' in self.path: return self.sende(422, {'detail': 'gibt es hier nicht'})
        a = json.loads(roh); text = a['text']; assert a['model_id'] == 'eleven_v4' and a['language_code'] == 'de'
        sag = text[text.index(']') + 1 :].strip()
        w = subprocess.run(['espeak-ng', '-v', 'de+m3', '-s', TEMPO, '--stdout', sag], capture_output=True, check=True).stdout
        f = subprocess.run(['ffmpeg', '-v', 'error', '-i', '-', '-af', 'adelay=350,apad=pad_dur=0.5', '-ar', '44100', '-b:a', '128k', '-f', 'mp3', '-'], input=w, capture_output=True, check=True).stdout
        d = len(f) * 8 / 128000 - 0.85; n = len(sag); r = len(text) - n
        z = [0.0] * r + [0.35 + d * i / n for i in range(n)]
        self.sende(200, {'audio_base64': base64.b64encode(f).decode(), 'alignment': {'characters': list(text), 'character_start_times_seconds': z, 'character_end_times_seconds': z[1:] + [0.35 + d]}})
HTTPServer(('127.0.0.1', PORT), H).serve_forever()
