import { createRoot } from 'react-dom/client'; import './styles.css'; import { App } from './App'; import { boot, useStore } from './lib/store';
const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'studio://lib/fonts.css'; document.head.append(l);
if (import.meta.env.MODE === 'test' || location.search.includes('test')) (window as any).__store = useStore; (window as any).__fsStore = useStore;
void boot(); createRoot(document.getElementById('root')!).render(<App />);
