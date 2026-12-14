import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { HangingSpidey } from './components/HangingSpidey';
import { Navbar } from './components/Navbar';
import { PortalTransition } from './components/PortalTransition';
import { SpiderWebCanvas } from './components/SpiderWebCanvas';
import { WebIntroLoader } from './components/WebIntroLoader';
import { CatalogProvider } from './context/CatalogContext';
import { RigProvider } from './context/RigContext';
import { AboutPage } from './pages/AboutPage';
import { CatalogPage } from './pages/CatalogPage';
import { CompareRigsPage } from './pages/CompareRigsPage';
import { GameDetailPage } from './pages/GameDetailPage';
import { MyRigPage } from './pages/MyRigPage';
import { PlaylistPage } from './pages/PlaylistPage';

export function App() {
  return (
    <BrowserRouter>
      <CatalogProvider>
        <RigProvider>
          <div className="relative min-h-screen sp-canvas-bg text-[#F5F6FA]">
            <WebIntroLoader />
            <SpiderWebCanvas />
            <HangingSpidey />
            <Navbar />
            <PortalTransition>
              <Routes>
                <Route path="/" element={<CatalogPage />} />
                <Route path="/game/:slug" element={<GameDetailPage />} />
                <Route path="/my-rig" element={<MyRigPage />} />
                <Route path="/compare" element={<CompareRigsPage />} />
                <Route path="/playlist" element={<PlaylistPage />} />
                <Route path="/about" element={<AboutPage />} />
              </Routes>
            </PortalTransition>
            <footer className="relative z-10 mt-12 border-t border-white/10 bg-[#08080F]/90 py-5 text-center text-xs text-slate-500">
              SPIDYSPEC // Official PC System Requirements &amp; Hardware Compatibility Checker • Zero Downloads
            </footer>
          </div>
        </RigProvider>
      </CatalogProvider>
    </BrowserRouter>
  );
}

export default App;
