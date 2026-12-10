# PDF to PPTX

> **Kötelező:** A program használata előtt telepítsd a Ghostscript 64 bites változatát. A `gs10080w64_installer.exe` telepítő a GitHub Release-ben is elérhető.
>
> **Windows SmartScreen:** Az alkalmazás jelenleg nincs kódaláíró tanúsítvánnyal aláírva, ezért a SmartScreen „ismeretlen forrás” figyelmeztetést jeleníthet meg. Csak a projekt GitHub Release oldaláról letöltött fájlt indítsd el. A figyelmeztetésnél a **További információ** → **Futtatás mindenképpen** lehetőséget választhatod.
>

 **Projektállapot:** Ez egy koncepcionális projekt, és a működése még nem garantált minden PDF-fel. Előfordulhatnak hibák vagy eltérések, ezért a konvertált fájl eredményét mindig ellenőrizd.


## Használat

1. Töltsd le a `pdf-to-pptx.exe` fájlt és a `gs10080w64_installer.exe` telepítőt a GitHub Release oldaláról.
2. Futtasd a Ghostscript telepítőjét (`gs10080...exe`), és fejezd be a telepítést.
3. Indítsd el a `pdf-to-pptx.exe` programot.
4. A megjelenő ablakban válaszd ki a konvertálandó PDF-fájlt.
5. A program minden PDF-oldalból egy képalapú PowerPoint-diát készít.

A `.pptx` fájl a kiválasztott PDF mellé, azonos fájlnévvel készül. A köztes PNG-oldalak egy, a PDF nevéből képzett `_images` mappába kerülnek (alkalmas lehet Resolme Arena-hoz, VMIX-hez, OBS-hez vagy egyéb hasonló funkciójú alkalmazáshoz).

A konverter megőrzi az eredeti PDF első oldalának képarányát: a diák méretaránya ehhez igazodik. Az eltérő arányú további oldalak torzítás nélkül, középre illesztve jelennek meg.

Minden diához 1 másodperces FADE áttűnés van beállítva.

A PNG-k készülése közben a program kiírja minden elkészült oldal képének fájlnevét.

Az exe részleteinél a cég neve, a kiadás verziója és a GitHub-repozitórium címe is megjelenik.

A konvertálás végén a program megvárja az Enter billentyűt, mielőtt bezárul.

## Ghostscript egyedi útvonalának beállítása

A program automatikusan megkeresi a Ghostscriptet a szokásos telepítési helyen. A `GS_EXECUTABLE` beállítása csak akkor szükséges, ha ott nem találja, vagy egyedi mappába telepítetted. Az értéknek a `gswin64c.exe` teljes elérési útját kell megadnia, nem csak a mappát.

Az alapértelmezett telepítési mappában így keresheted meg:

```powershell
Get-ChildItem "$env:ProgramFiles\gs" -Filter gswin64c.exe -Recurse -ErrorAction SilentlyContinue |
  Select-Object -ExpandProperty FullName
```

Ideiglenes beállításhoz add meg az útvonalat ugyanabban a PowerShell-ablakban, ahonnan elindítod a programot:

```powershell
$env:GS_EXECUTABLE = "C:\Program Files\gs\gs10.08.0\bin\gswin64c.exe"
& $env:GS_EXECUTABLE -version
.\pdf-to-pptx.exe
```

A `-version` paranccsal ellenőrizheted, hogy a Ghostscript elindul-e. Az útvonalat cseréld a saját telepítési helyedre; a `pdf-to-pptx.exe` elérési útját is igazítsd ahhoz, ahová letöltötted.

Tartós, csak a saját Windows-felhasználódra érvényes beállításhoz futtasd:

```powershell
[Environment]::SetEnvironmentVariable(
  "GS_EXECUTABLE",
  "C:\Program Files\gs\gs10.08.0\bin\gswin64c.exe",
  "User"
)
```

A tartós beállítás csak az ezután elindított programokra érvényes, ezért zárd be, majd indítsd újra a konvertert.

## Hibaelhárítás

- **A Ghostscript nem található:** ellenőrizd, hogy a 64 bites Ghostscript telepítése sikeres volt-e, és szükség esetén állítsd be a fenti `GS_EXECUTABLE` útvonalat.
- **A fájlválasztás megszakadt:** indítsd újra a programot, és válassz ki egy PDF-fájlt.
- **SmartScreen-figyelmeztetés:** ez a jelenlegi, aláíratlan kiadásnál várható figyelmeztetés; önmagában nem jelent vírusészlelést.
