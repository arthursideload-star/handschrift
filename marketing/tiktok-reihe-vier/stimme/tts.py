import json, os, sys, subprocess
# Schlüssel aus FISH_API_KEY; in der Claude-Cloud setzt der Proxy ihn ein, dort reicht der Platzhalter.
KEY = os.environ.get("FISH_API_KEY", "dummy")
def tts(text, ref, out, model="s3-pro-free", speed=1.0, temp=0.7, fmt="wav"):
    body = {"text": text, "reference_id": ref, "format": fmt, "sample_rate": 44100, "temperature": temp, "top_p": 0.7,
            "prosody": {"speed": speed, "normalize_loudness": True}, "normalize": True, "language": "de", "latency": "normal"}
    r = subprocess.run(["curl", "-s", "-X", "POST", "https://api.fish.audio/v1/tts", "-H", f"Authorization: Bearer {KEY}",
                        "-H", "Content-Type: application/json", "-H", f"model: {model}", "--data-binary", "@-", "-o", out, "-w", "%{http_code}"],
                       input=json.dumps(body), capture_output=True, text=True)
    return r.stdout
if __name__ == "__main__":
    text, ref, out = sys.argv[1:4]; model = sys.argv[4] if len(sys.argv) > 4 else "s3-pro-free"
    print(tts(text, ref, out, model))
