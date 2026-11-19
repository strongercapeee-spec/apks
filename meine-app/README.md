# Meine App

Einfache Android-App (Kotlin), die automatisch von GitHub Actions zu einer APK gebaut wird.

## APK aufs Handy holen
1. Auf GitHub im Repo auf **Actions** tippen.
2. Den neuesten Lauf von **„APK bauen“** öffnen (grüner Haken = fertig).
3. Unten bei **Artifacts** auf `meine-app-apk` tippen → ZIP herunterladen.
4. ZIP entpacken, `app-debug.apk` öffnen und installieren
   (ggf. „Installation aus unbekannten Quellen“ erlauben).

Code liegt in `app/src/main/java/de/meineapp/MainActivity.kt`.
