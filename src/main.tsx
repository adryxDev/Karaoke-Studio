import {createRoot} from 'react-dom/client';import './index.css';import App from './App';import Phone from './Phone';
createRoot(document.getElementById('root')!).render(location.pathname.startsWith('/phone')?<Phone/>:<App/>);
