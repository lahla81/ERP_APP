/**
 * الشريط العلوي الموحد لجميع صفحات النظام
 * المسار: frontend/src/components/ui/PageHeader.jsx
 */

export default function PageHeader({
  title,
  subtitle = '',
  icon = null,
  badge = null,
  actions = null,
}) {
  return (
    <header className="df-topbar">
      <div className="df-topbar-brand">
        {icon && <div className="df-topbar-icon">{icon}</div>}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <h2 className="df-topbar-title">{title}</h2>
            {badge}
          </div>
          {subtitle && <p className="df-topbar-subtitle">{subtitle}</p>}
        </div>
      </div>

      {actions && <div className="df-topbar-actions">{actions}</div>}
    </header>
  );
}
