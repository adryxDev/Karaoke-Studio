import {createRoot} from 'react-dom/client';import './index.css';import Auth from './Auth';import Phone from './Phone';
createRoot(document.getElementById('root')!).render(location.pathname.startsWith('/phone')?<Phone/>:<Auth/>);
