import { useEffect, useRef } from 'react';
import { CalendarDays, FileText, X } from 'lucide-react';
import type { Contract } from './Contracts';
import { money } from './contract-finance';
import { useAgreementBalances, unavailableFinance } from './use-agreement-balances';
import './contract-details.css';

const text = (value: string | null) => value || 'Не указано';
const date = (value: string | null) => value ? new Date(value).toLocaleDateString('ru-RU') : 'Не указана';

export default function ContractDetails({ contract, onClose }: { contract: Contract; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const balances = useAgreementBalances([contract]);
  const finance = balances[contract.id] || unavailableFinance;
  const balanceClass = finance.balance === null ? 'unknown' : finance.balance < 0 ? 'negative' : 'positive';
  useEffect(() => {
    const element = dialog.current!;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    element.showModal();
    document.body.style.overflow = 'hidden';
    return () => { element.close(); document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={dialog} className="contract-view-dialog" aria-labelledby="contract-view-title" onCancel={onClose} onClick={event => {
    if (event.target !== dialog.current) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
  }}>
    <header className="cv-header"><div><span className="cv-eyebrow">ВЗАИМОРАСЧЁТЫ / ДОГОВОРЫ</span><h2 id="contract-view-title">Просмотр договора</h2></div>
      <button type="button" className="cv-icon-button" aria-label="Закрыть карточку договора" onClick={onClose}><X size={20}/></button>
    </header>
    <div className="cv-content">
      <section className="cv-summary" aria-label="Договор">
        <div className="cv-name"><span className={'cv-status-dot ' + (contract.isActive ? 'active' : 'inactive')}/><h3>{text(contract.name)}</h3></div>
        <p className="cv-template"><FileText size={15}/>{text(contract.template)}</p>
        <div className="cv-summary-meta"><span>Номер: <strong>{text(contract.number)}</strong></span><span><CalendarDays size={16}/>{date(contract.date)}</span>
          <span className={'cv-status ' + (contract.isActive ? 'active' : 'inactive')}>{contract.isActive ? 'Действует' : 'Не действует'}</span></div>
      </section>
      <section className="cv-section" aria-labelledby="cv-main-title"><h3 id="cv-main-title">Основные сведения</h3><dl className="cv-fields">
        <div><dt>Номер договора</dt><dd>{text(contract.number)}</dd></div><div><dt>Дата договора</dt><dd>{date(contract.date)}</dd></div>
        <div><dt>Тип договора</dt><dd>{contract.type === 'client' ? 'Организации перевозок' : 'С экспедиторами'}</dd></div><div><dt>Шаблон договора</dt><dd>{text(contract.template)}</dd></div>
      </dl></section>
      <section className="cv-section" aria-labelledby="cv-parties-title"><h3 id="cv-parties-title">Стороны договора</h3><div className="cv-parties">
        <section className="cv-party" aria-label="Заказчик"><h4>Заказчик</h4><p>{contract.customerId ? <a className="cv-counterparty-link" href={'/settlements/counterparties?counterpartyId='+encodeURIComponent(contract.customerId)} target="_blank" rel="noopener noreferrer">{text(contract.customer)}</a> : text(contract.customer)}</p><dl><div><dt>ИНН</dt><dd>{text(contract.customerInn)}</dd></div><div><dt>ОКПО</dt><dd>{text(contract.customerOkpo)}</dd></div></dl></section>
        <section className="cv-party" aria-label="Исполнитель"><h4>Исполнитель</h4><p>{contract.performerId ? <a className="cv-counterparty-link" href={'/settlements/counterparties?counterpartyId='+encodeURIComponent(contract.performerId)} target="_blank" rel="noopener noreferrer">{text(contract.performer)}</a> : text(contract.performer)}</p><dl><div><dt>ИНН</dt><dd>{text(contract.performerInn)}</dd></div><div><dt>ОКПО</dt><dd>{text(contract.performerOkpo)}</dd></div></dl></section>
      </div></section>
      <section className="cv-section" aria-labelledby="cv-period-title"><h3 id="cv-period-title">Срок действия</h3><dl className="cv-fields cv-period">
        <div><dt>Начало действия</dt><dd>{date(contract.dateBeg)}</dd></div><div><dt>Окончание действия</dt><dd>{contract.dateEnd ? date(contract.dateEnd) : 'Бессрочно'}</dd></div><div><dt>Дата прекращения</dt><dd>{contract.dateStop ? date(contract.dateStop) : 'Не указана'}</dd></div>
      </dl></section>
      <section className="cv-section" aria-labelledby="cv-finance-title"><h3 id="cv-finance-title">Взаиморасчёты</h3>
        <div className="cv-finance"><div><span>Оперативный остаток</span><strong className={balanceClass}>{money(finance.balance, true)}</strong></div>
          <div><span>Задолженность</span><strong className={balanceClass}>{finance.balance === null ? 'Не определена' : finance.balance < 0 ? finance.debtSince ? 'с '+date(finance.debtSince) : 'Дата не определена' : 'Отсутствует'}</strong></div></div>
        <h4 className="cv-movement-title">Движение в текущем периоде</h4><dl className="cv-fields"><div><dt>Начислено</dt><dd>{money(finance.accrued)}</dd></div><div><dt>Оплачено</dt><dd>{money(finance.paid)}</dd></div></dl>
      </section>
    </div>
    <footer><button type="button" onClick={onClose}>Закрыть</button></footer>
  </dialog>;
}
