# System-Optimierer

Android-App (Kotlin), optimiert für Samsung Galaxy A57 – läuft aber auf jedem Android-Handy ab Android 8.

## Funktionen
- **Geräteerkennung**: erkennt automatisch Modell (z. B. Galaxy A57 / SM-A576B), Android- & One-UI-Version, Sicherheitspatch.
- **Herkunft & Region**: Herkunftsland über Samsung-CSC-Code, Firmware-Region (z. B. `XX` = Europa) und Modellvariante (`B` = Europa/International),
  dazu **„Aus der EU? Ja/Nein“** sowie SIM-Land, Netz-Land, Sprache und Zeitzone.
- **Systemzustand mit Punktzahl**: RAM, Speicher, Akku (Stand, Temperatur, Zustand), Zeit seit Neustart, Animationsgeschwindigkeit, Energiesparmodus.
- **Optimierungs-Tipps** passend zum Zustand + Direkt-Knöpfe zu Samsung Gerätewartung, Speicher, Akku-Optimierung, Entwickleroptionen.
- **App-Analyse** (nach Freigabe „Nutzungsdatenzugriff“): Apps mit dem meisten Cache, Apps, die über 30 Tage nicht genutzt wurden, größte Apps – antippen öffnet die App-Info zum Cache leeren/Deinstallieren.

> Ohne Root darf Android keiner App erlauben, fremde Apps zu beenden oder deren Cache zu löschen.
> Die App analysiert deshalb und führt dich direkt zur passenden Einstellung.

## APK holen
GitHub → **Actions** → neuester Lauf „APK bauen“ → unter **Artifacts** `system-optimierer-apk` herunterladen → entpacken → `app-debug.apk` installieren.
