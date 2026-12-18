import React, { useState, useRef } from 'react';
import { X, Download, Upload, FileText, Loader2, User as UserIcon } from 'lucide-react';
import { exportMyData, importMyData } from '../api';
import { ImportSummary } from '../types';
import { formatLocalDate } from '../utils/taskDate';
import './ManagementModals.css';
import ModalFrame from './ModalFrame';

interface DataBackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  username: string;
  role?: string;
  onNotify: (type: 'info' | 'warning' | 'error', message: string) => void;
  onRefreshData: () => void;
  notifications?: React.ReactNode;
}

export const DataBackupModal: React.FC<DataBackupModalProps> = ({
  isOpen,
  onClose,
  username,
  role,
  onNotify,
  onRefreshData,
  notifications,
}) => {
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleExport = async () => {
    setExporting(true);
    try {
      const data = await exportMyData();
      const jsonStr = JSON.stringify(data, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${username}_tasks_${formatLocalDate(new Date())}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onNotify('info', 'Резервная копия ваших данных успешно скачана');
    } catch (err: any) {
      onNotify('error', err.message || 'Ошибка экспорта данных');
    } finally {
      setExporting(false);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
    }
  };

  const handleImport = async () => {
    if (!selectedFile) return;

    setImporting(true);
    try {
      const text = await selectedFile.text();
      const parsed = JSON.parse(text);
      const res: ImportSummary = await importMyData(parsed);
      onNotify(
        'info',
        `Успешно импортировано: ${res.tasks_imported} задач, ${res.templates_imported ?? 0} шаблонов, ${res.tags_imported} тегов, ${res.priorities_imported} приоритетов`
      );
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onRefreshData();
      onClose();
    } catch (err: any) {
      onNotify('error', `Ошибка импорта: ${err.message || 'Некорректный JSON файл'}`);
    } finally {
      setImporting(false);
    }
  };

  return (
    <ModalFrame className="mgmt-modal-overlay" labelId="backup-title" onClose={() => {
      if (!importing && !exporting) onClose();
    }} closeOnBackdrop={false}>
      <div className="mgmt-modal-card">
        {/* Заголовок */}
        <div className="mgmt-modal-header">
          <div className="mgmt-modal-title-group">
            <div className="mgmt-modal-icon-badge" style={{ background: 'var(--today-card-bg)', border: '1px solid var(--today-card-border)', color: 'var(--today-card-date)' }}>
              <UserIcon size={20} />
            </div>
            <div>
              <h2 className="mgmt-modal-title" id="backup-title">Профиль и данные</h2>
              <p className="mgmt-modal-subtitle">
                Профиль пользователя и резервное копирование задач
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="mgmt-modal-close-btn"
            title="Закрыть"
          >
            <X size={18} />
          </button>
        </div>

        {/* Тело */}
        <div className="mgmt-modal-body">
          {/* Карточка профиля */}
          <div className="mgmt-section-box" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{
                width: 44,
                height: 44,
                borderRadius: '50%',
                background: 'var(--today-card-bg)',
                border: '1.5px solid var(--today-card-border)',
                color: 'var(--today-card-date)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}>
                <UserIcon size={22} />
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: '1.05rem', color: 'var(--text-primary)' }}>
                  {username}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-hint)' }}>
                  {role === 'admin' ? 'Администратор' : 'Пользователь'}
                </div>
              </div>
            </div>
          </div>

          {/* Секция экспорта */}
          <div className="mgmt-section-box">
            <h3 className="mgmt-section-title">
              <Download size={16} color="var(--accent-color)" />
              Экспорт данных (резервная копия)
            </h3>
            <p className="mgmt-section-desc">
              Скачать все ваши задачи, описания, теги, комментарии и приоритеты в одном JSON-файле.
            </p>

            <button
              type="button"
              onClick={handleExport}
              disabled={exporting}
              className="mgmt-btn-primary"
            >
              {exporting ? <Loader2 size={14} className="spin-loader" /> : <Download size={14} />}
              {exporting ? 'Формирование файла...' : 'Скачать резервную копию JSON'}
            </button>
          </div>

          {/* Секция импорта */}
          <div className="mgmt-section-box">
            <h3 className="mgmt-section-title">
              <Upload size={16} color="var(--accent-color)" />
              Импорт данных из файла
            </h3>
            <p className="mgmt-section-desc">
              Восстановите или добавьте задачи из сохраненного ранее JSON. Теги и приоритеты создадутся автоматически.
            </p>

            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileSelect}
              accept=".json,application/json"
              className="mgmt-file-input"
            />

            {selectedFile && (
              <div className="mgmt-file-box">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden' }}>
                  <FileText size={16} color="var(--accent-color)" />
                  <span style={{ textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                    {selectedFile.name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleImport}
                  disabled={importing}
                  className="mgmt-btn-success"
                  style={{ height: 30, padding: '0 10px', fontSize: 12 }}
                >
                  {importing ? <Loader2 size={12} className="spin-loader" /> : <Upload size={12} />}
                  {importing ? 'Импорт...' : 'Применить'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Футер */}
        <div className="mgmt-modal-footer">
          <button
            type="button"
            onClick={onClose}
            className="mgmt-btn-secondary"
          >
            Закрыть
          </button>
        </div>
      </div>
      {notifications}
    </ModalFrame>
  );
};

export default DataBackupModal;
