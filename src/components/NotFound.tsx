import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { MapPinOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { reportEgg } from '../utils/eggHunt';

const NotFound: React.FC = () => {
  const { t } = useTranslation();
    const location = useLocation();

    useEffect(() => {
        // Log detailed error info for debugging
        reportEgg('notfound');
        console.error(`[ROUTING ERROR] 404 Page Not Found`);
        console.error(`[ROUTING ERROR] Attempted Path: ${location.pathname}`);
        console.error(`[ROUTING ERROR] Search Params: ${location.search}`);
        console.error(`[ROUTING ERROR] Full URL: ${window.location.href}`);
    }, [location]);

    return (
        <div className="app-window">
            <div className="aw-content" style={{ display: 'flex', flex: 1, overflow: 'auto' }}>
                <section className="aw-card aw-fade-in" style={{ width: '100%', maxWidth: 440, margin: 'auto', padding: 'calc(var(--aw-pad) * 1.7)', textAlign: 'center' }}>
                    <span className="aw-card-icon" style={{ width: 52, height: 52, borderRadius: 16, margin: '0 auto' }}><MapPinOff size={24} /></span>
                    <h1 className="aw-title" style={{ marginTop: 14 }}>{t('Page Not Found')}</h1>
                    <p className="aw-desc" style={{ marginTop: 6 }}>
                        {t('This window could not be opened. Close it and try again from the menu. If it happens again, contact support and give them the path below.')}
                    </p>
                    <p className="aw-panel aw-meta" style={{ margin: '14px 0 0', overflowWrap: 'anywhere' }}>
                        {t('Path:')} <span className="font-mono aw-strong">{location.pathname}</span>
                    </p>
                    <button type="button" className="aw-btn aw-btn-primary" style={{ marginTop: 16 }} onClick={() => window.close()}>
                        {t('Close Window')}
                    </button>
                    {/* Easter egg #4 */}
                    <div className="aw-meta" style={{ marginTop: 18, fontStyle: 'italic', fontWeight: 400 }}>
                        <p style={{ margin: 0 }}>Lost? We were too, once. Then we built this. - Kova</p>
                        <p style={{ margin: '4px 0 0' }}>Riddle: hold everything at once where the company signs its name; the ink is hiding.</p>
                    </div>
                </section>
            </div>
        </div>
    );
};

export default NotFound;
