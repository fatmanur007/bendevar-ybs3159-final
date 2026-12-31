"""BendeVar Asistan, Windows masaüstü uygulaması (P17).

Uygulama sitenin asistan sayfasını (asistan.html) kendi penceresinde açar. Fiyat, müsaitlik, yetki,
talep ve dil modeli çağrısı yalnız sunucudadır; burada iş kuralı ve API anahtarı YOKTUR.

Çalıştırma: pythonw ai-app/src/masaustu.py   (ayrıntı: ai-app/README.md)
"""

from __future__ import annotations

import ctypes
import os
import sys
from pathlib import Path
from urllib.parse import urlsplit

from PySide6.QtCore import QSettings, Qt, QUrl
from PySide6.QtGui import QAction, QColor, QDesktopServices, QFont, QIcon, QKeySequence, QPixmap
from PySide6.QtWebEngineCore import QWebEnginePage, QWebEngineProfile, QWebEngineSettings
from PySide6.QtWebEngineWidgets import QWebEngineView
from PySide6.QtWidgets import (
    QApplication, QHBoxLayout, QLabel, QMainWindow, QPushButton, QStackedWidget, QToolBar, QVBoxLayout, QWidget,
)

SURUM = "1.0"
KIMLIK = "BendeVar.Asistan.1"  # görev çubuğunda Python'dan ayrı, kendi simgesiyle görünür
VARSAYILAN = "http://127.0.0.1:8765"
VARLIK = Path(__file__).resolve().parent.parent / "assets"

STIL = """
QMainWindow, QWidget#bos { background: #FCFAF5; }
QToolBar { background: #FCFAF5; border: 0; border-bottom: 1px solid #D5DED8; padding: 4px 8px; spacing: 4px; }
QToolButton { color: #17251C; padding: 8px 12px; border: 0; border-radius: 6px; font-weight: 600; }
QToolButton:hover { background: #E4F2E8; }
QToolButton:focus { border: 2px solid #08783B; }
QToolButton:disabled { color: #65746B; }
QLabel#baslik { color: #17251C; font-size: 26px; font-weight: 800; }
QLabel#metin { color: #65746B; font-size: 15px; }
QPushButton { background: #08783B; color: #F5F7F5; border: 2px solid #08783B; border-radius: 6px; padding: 11px 22px; font-weight: 700; }
QPushButton:hover { background: #06612F; }
QPushButton:focus { border-color: #17251C; }
"""


def sunucu_adresi() -> str:
    """BENDEVAR_URL ile değişir. http yalnız bu bilgisayar için, başka sunucu için https gerekir."""
    adres = (os.environ.get("BENDEVAR_URL") or VARSAYILAN).strip().rstrip("/")
    u = urlsplit(adres)
    yerel = u.hostname in ("127.0.0.1", "localhost", "::1")
    if not u.hostname or u.username or u.path or u.query or not (u.scheme == "https" or (u.scheme == "http" and yerel)):
        raise ValueError("BENDEVAR_URL https://alan-adi ya da http://127.0.0.1:port biçiminde olmalı.")
    return adres


def koken(url: QUrl) -> tuple[str, str, int]:
    return url.scheme(), url.host(), url.port(443 if url.scheme() == "https" else 80)


class Sayfa(QWebEnginePage):
    """Pencerede yalnız BendeVar açılır; dış bağlantı varsayılan tarayıcıya gider."""

    def __init__(self, profil: QWebEngineProfile, ana: QUrl, ust=None):
        super().__init__(profil, ust)
        self._ana = koken(ana)

    def acceptNavigationRequest(self, url, tur, ana_cerceve):  # noqa: N802 (Qt adı)
        if url.scheme() == "about" or koken(url) == self._ana:
            return True
        if url.scheme() in ("http", "https", "mailto") and tur == QWebEnginePage.NavigationType.NavigationTypeLinkClicked:
            QDesktopServices.openUrl(url)
        return False


class Pencere(QMainWindow):
    def __init__(self, adres: str):
        super().__init__()
        self.adres = adres
        self.asistan = QUrl(adres + "/asistan.html")
        self.setWindowTitle("BendeVar Asistan")
        self.setWindowIcon(simge())
        self.setMinimumSize(420, 560)
        self.resize(980, 800)

        # Kalıcı çerez yok: oturum uygulama kapanınca biter (ortak bilgisayarda hesap açık kalmaz)
        self.profil = QWebEngineProfile(self)
        self.profil.setHttpUserAgent(f"{self.profil.httpUserAgent()} BendeVarAsistan/{SURUM}")
        self.gorunum = QWebEngineView(self)
        self.sayfa = Sayfa(self.profil, self.asistan, self)
        self.sayfa.setBackgroundColor(QColor("#F5F7F5"))
        self.gorunum.setPage(self.sayfa)
        a = self.sayfa.settings()
        a.setAttribute(QWebEngineSettings.WebAttribute.LocalContentCanAccessRemoteUrls, False)
        a.setAttribute(QWebEngineSettings.WebAttribute.PluginsEnabled, False)
        self.sayfa.newWindowRequested.connect(self.yeni_pencere)
        self.sayfa.loadFinished.connect(self.yuklendi)
        self.sayfa.renderProcessTerminated.connect(lambda *_: self.baglanti_yok("Sayfa beklenmedik biçimde kapandı."))
        self.sayfa.titleChanged.connect(lambda b: self.setWindowTitle(b.replace(" | ", " · ") if b and "BendeVar" in b else "BendeVar Asistan"))

        self.yigin = QStackedWidget()
        self.yigin.addWidget(self.gorunum)
        self.yigin.addWidget(self._baglanti_ekrani())
        self.setCentralWidget(self.yigin)
        self._arac_cubugu()

        self.ayar = QSettings("BendeVar", "Asistan")
        konum = self.ayar.value("pencere")
        if konum:
            self.restoreGeometry(konum)
        self.git()

    def _arac_cubugu(self):
        cubuk = QToolBar("Gezinme", self)
        cubuk.setMovable(False)
        cubuk.setContextMenuPolicy(Qt.ContextMenuPolicy.PreventContextMenu)
        self.addToolBar(cubuk)
        for ad, kisayol, is_ in (
            ("Geri", "Alt+Left", self.gorunum.back),
            ("Asistan", "Alt+Home", self.git),
            ("Keşfet", "", lambda: self.git("/urunler.html")),
            ("Hesabım", "", lambda: self.git("/hesap.html")),
            ("Yenile", "F5", self.yenile),
        ):
            e = QAction(ad, self)
            if kisayol:
                e.setShortcut(QKeySequence(kisayol))
                e.setToolTip(f"{ad} ({kisayol})")
            e.triggered.connect(lambda _=False, f=is_: f())
            cubuk.addAction(e)
            if ad == "Geri":
                self.geri = e
                e.setEnabled(False)
        self.sayfa.urlChanged.connect(lambda _: self.geri.setEnabled(self.sayfa.history().canGoBack()))

    def _baglanti_ekrani(self) -> QWidget:
        w = QWidget()
        w.setObjectName("bos")
        d = QVBoxLayout(w)
        d.setContentsMargins(48, 48, 48, 48)
        d.setSpacing(14)
        d.addStretch(1)
        logo = QLabel()
        logo.setPixmap(QPixmap(str(VARLIK / "bendevar.png")).scaled(72, 72, Qt.AspectRatioMode.KeepAspectRatio, Qt.TransformationMode.SmoothTransformation))
        baslik = QLabel("BendeVar'a ulaşılamadı")
        baslik.setObjectName("baslik")
        self.bos_metin = QLabel()
        self.bos_metin.setObjectName("metin")
        self.bos_metin.setWordWrap(True)
        yeniden = QPushButton("Yeniden dene")
        yeniden.clicked.connect(self.yenile)
        satir = QHBoxLayout()
        satir.addWidget(yeniden)
        satir.addStretch(1)
        for o in (logo, baslik, self.bos_metin):
            d.addWidget(o)
        d.addLayout(satir)
        d.addStretch(2)
        return w

    def git(self, yol: str = "/asistan.html"):
        self.hedef = QUrl(self.adres + yol)
        self.sayfa.load(self.hedef)

    def yenile(self):
        if self.yigin.currentIndex() == 1:
            self.sayfa.load(self.hedef)
        else:
            self.sayfa.triggerAction(QWebEnginePage.WebAction.Reload)

    def yeni_pencere(self, istek):
        url = istek.requestedUrl()
        if koken(url) == koken(self.asistan):
            self.sayfa.load(url)
        elif url.scheme() in ("http", "https"):
            QDesktopServices.openUrl(url)

    def yuklendi(self, tamam: bool):
        if tamam:
            self.yigin.setCurrentIndex(0)
        else:
            self.baglanti_yok("Sunucu çalışmıyor ya da bağlantı kesildi. Sunucuyu başlatıp yeniden dene.")

    def baglanti_yok(self, neden: str):
        url = self.sayfa.url()
        if koken(url) == koken(self.asistan):
            self.hedef = url
        self.bos_metin.setText(f"{neden}\nAdres: {self.adres}")
        self.yigin.setCurrentIndex(1)

    def closeEvent(self, e):  # noqa: N802 (Qt adı)
        self.ayar.setValue("pencere", self.saveGeometry())
        self.gorunum.setPage(None)
        self.sayfa.deleteLater()  # profil sayfadan önce silinirse Qt uyarı verir
        super().closeEvent(e)


def simge() -> QIcon:
    return QIcon(str(VARLIK / "bendevar.ico"))


def main() -> int:
    if sys.platform == "win32":
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(KIMLIK)
    app = QApplication(sys.argv)
    app.setApplicationName("BendeVar Asistan")
    app.setApplicationVersion(SURUM)
    app.setWindowIcon(simge())
    app.setFont(QFont("Segoe UI", 10))
    app.setStyleSheet(STIL)
    try:
        adres = sunucu_adresi()
    except ValueError as h:
        from PySide6.QtWidgets import QMessageBox

        QMessageBox.critical(None, "BendeVar Asistan", str(h))
        return 2
    p = Pencere(adres)
    p.show()
    return app.exec()


if __name__ == "__main__":
    sys.exit(main())
