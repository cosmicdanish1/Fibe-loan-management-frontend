import React, { useState, useEffect, useCallback, useRef } from 'react';
import { message } from 'antd';
import { Loader2, RotateCcw, Search, Users } from 'lucide-react';
import { apiService } from '../../../services/api';
import { useTranslation } from 'react-i18next';

interface User {
    id: number;
    username: string;
    email: string;
    firstName: string;
    lastName: string;
    role: string;
    permissions?: string[];
    isActive: boolean;
}

interface UserLookupProps {
    onSelect?: (user: User) => void;
    onClose?: () => void;
    isModal?: boolean;
}

const UserLookup: React.FC<UserLookupProps> = ({ onSelect, onClose, isModal = false }) => {
  const { t } = useTranslation();
    const [searchTerm, setSearchTerm] = useState('');
    const [users, setUsers] = useState<User[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    // Only the newest request may change the list, so a slow answer to an older search never replaces it.
    const requestRef = useRef(0);
    // The search text the list on screen belongs to (null = no usable list), and the pause timer before a typed search
    // runs: Enter must never pick a user from a list that is older than what is typed in the box.
    const loadedTermRef = useRef<string | null>(null);
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const fetchUsers = useCallback(async (search: string = ''): Promise<User[] | null> => {
        const request = ++requestRef.current;
        setIsLoading(true);
        setError(null);
        try {
            // ES-1261: the server gives at most 100 users a page, so the list is read page by page
            const PAGE_SIZE = 100;
            const allUsers: User[] = [];
            let response = await apiService.getUsers({ page: 1, limit: PAGE_SIZE });
            for (let page = 1; response.success && response.data; ) {
                const batch: User[] = response.data.users || [];
                allUsers.push(...batch);
                const total = Number((response.data as any).total) || 0;
                if (batch.length < PAGE_SIZE || (total > 0 && allUsers.length >= total) || page >= 100) break;
                page++;
                response = await apiService.getUsers({ page, limit: PAGE_SIZE });
            }
            if (request !== requestRef.current) return null;
            if (response.success && response.data) {

                // Client-side filtering to maintain the "instant search" feel similar to MemberLookup
                const filtered = search.trim()
                    ? allUsers.filter((u: any) =>
                        u.username.toLowerCase().includes(search.toLowerCase()) ||
                        u.firstName?.toLowerCase().includes(search.toLowerCase()) ||
                        u.lastName?.toLowerCase().includes(search.toLowerCase()) ||
                        u.role.toLowerCase().includes(search.toLowerCase())
                    )
                    : allUsers;

                setUsers(filtered);
                loadedTermRef.current = search.trim();
                return filtered;
            } else {
                throw new Error(response.error || 'Failed to fetch users');
            }
        } catch (err: any) {
            if (request !== requestRef.current) return null;
            loadedTermRef.current = null;
            console.error('Fetch error:', err);
            setError(err.message || 'Failed to load users. Please try again.');
            message.error(t('Failed to load users'));
            return null;
        } finally {
            if (request === requestRef.current) setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchUsers();
        // Auto focus input on mount
        setTimeout(() => {
            inputRef.current?.focus();
        }, 100);
        // Closed: an answer still on its way must not select anyone.
        return () => { requestRef.current++; };
    }, [fetchUsers]);

    useEffect(() => {
        debounceRef.current = setTimeout(() => {
            fetchUsers(searchTerm);
        }, 300);
        return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
    }, [searchTerm, fetchUsers]);

    const handleSelect = (user: User) => {
        onSelect?.(user);
        onClose?.();
    };

    const body = (
        <>
            <div className="aw-input-wrap has-icon" style={{ flex: 'none' }}>
                <Search size={13} />
                <input
                    ref={inputRef}
                    aria-label={t('Find user')}
                    placeholder={t('Search identities by name, role or username...')}
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="aw-input"
                    onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                            onClose?.();
                        }
                        if (e.key === 'Enter') {
                            e.preventDefault();
                            if (searchTerm.trim() === loadedTermRef.current) {
                                // the list on screen is the result of what is typed
                                if (users[0]) handleSelect(users[0]);
                            } else {
                                // typed but not searched yet: search now and pick from THAT result
                                if (debounceRef.current) clearTimeout(debounceRef.current);
                                fetchUsers(searchTerm).then(rows => { if (rows?.[0]) handleSelect(rows[0]); });
                            }
                        }
                    }}
                />
            </div>

            {error ? (
                <div className="aw-empty" role="alert" style={{ padding: 32 }}>
                    <p className="aw-strong" style={{ margin: 0, color: 'var(--aw-danger)' }}>{error}</p>
                    <button type="button" className="aw-btn aw-btn-primary aw-btn-sm" onClick={() => fetchUsers(searchTerm)}>
                        <RotateCcw size={12} /> {t('Retry Connection')}
                    </button>
                </div>
            ) : (
                <div className="aw-table-wrap" style={{ flex: 1, minHeight: 0 }}>
                    <table className="aw-table" style={{ minWidth: 600 }}>
                        <thead>
                            <tr>
                                <th style={{ width: 150 }}>{t('User Name')}</th>
                                <th>{t('Full Name')}</th>
                                <th style={{ width: 180 }}>{t('User Level')}</th>
                                <th style={{ width: 110 }}>{t('Status')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {users.length === 0 ? (
                                <tr><td colSpan={4}><div className="aw-empty" style={{ padding: 28 }}>
                                    {isLoading ? <Loader2 size={18} className="aw-spin" aria-label={t('Loading...')} /> : <span className="aw-meta">{t('No identities matching your search')}</span>}
                                </div></td></tr>
                            ) : users.map((user) => (
                                <tr key={user.id} className="is-clickable" onClick={() => handleSelect(user)}>
                                    <td className="is-accent">{user.username}</td>
                                    <td style={{ textTransform: 'uppercase' }}>{user.firstName} {user.lastName}</td>
                                    <td className="is-muted">{user.role}</td>
                                    <td><span className={`aw-pill ${user.isActive ? 'tone-success' : 'tone-danger'}`}>{user.isActive ? t('Active') : t('Inactive')}</span></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            <div className="aw-inline" style={{ flex: 'none', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="aw-meta"><strong>{users.length}</strong> {t('Identities Found')}</span>
                <span className="aw-meta" style={{ fontStyle: 'italic' }}>{t('Enter to select')}</span>
            </div>
        </>
    );

    const content = (
        <div className="aw-content" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--aw-gap)', overflow: 'hidden' }}>
            {body}
        </div>
    );

    if (isModal) return <div className="app-window" style={{ height: '100%', minHeight: 0 }}>{content}</div>;

    return (
        <div className="app-window">
            <div className="aw-header aw-ambient">
                <div className="min-w-0">
                    <h1 className="aw-title">{t('Identity Directory')}</h1>
                    <p className="aw-desc">{t('Secure Access Registry')}</p>
                </div>
                <div className="aw-actions">
                    <span className="aw-pill tone-info"><Users size={12} /> {users.length} {t('Users')}</span>
                </div>
            </div>
            {content}
        </div>
    );
};

export default UserLookup;
