"""Baut die Szenen mit Zack. Anleitung: scripts/szenen/lib.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib
if '--design' in sys.argv:
    lib.DESIGN = sys.argv[sys.argv.index('--design') + 1]
os.makedirs(os.path.join(lib.ROOT, 'js/szenen'), exist_ok=True)
import pro, schrift  # noqa: E402,F401  (bauen beim Laden)
