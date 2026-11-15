import { useEffect, useId, useState, type ReactNode } from 'react';
import { CalendarDays } from 'lucide-react';
import { request } from './api';
import type { Contract } from './Contracts';
import './counterparty-settlements.css';

const rubles = (value: number) => value.toLocaleString('ru-RU') + ' ₽';
const currentMonthDate = (lastDay = false) => {
  const now = new Date();
  const day = lastDay ? new Date(now.getFullYear(), now.getMonth()+1, 0).getDate() : 1;
  return `${String(day).padStart(2,'0')}.${String(now.getMonth()+1).padStart(2,'0')}.${now.getFullYear()}`;
};
const parsePeriodDate = (value: string) => {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value);
  if(!match)return null;
  const [,day,month,year] = match;
  const date = new Date(Number(year),Number(month)-1,Number(day));
  return Number(year)>=1000 && date.getFullYear()===Number(year) && date.getMonth()===Number(month)-1 && date.getDate()===Number(day) ? `${year}-${month}-${day}` : null;
};
function PeriodDateInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <span className="cs-date-input">
    <input type="text" inputMode="numeric" placeholder="ДД.ММ.ГГГГ" maxLength={10} aria-label={label} value={value} onChange={event=>onChange(event.target.value)}/>
    <span className="cs-date-picker"><CalendarDays size={16} aria-hidden="true"/><input type="date" aria-label={'Выбрать дату: '+label} value={parsePeriodDate(value) || ''} onClick={event=>{event.currentTarget.showPicker?.();}} onChange={event=>{const [year,month,day]=event.target.value.split('-');if(year && month && day)onChange(`${day}.${month}.${year}`);}}/></span>
  </span>;
}
const months = ['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'];
const series = [
  { name: 'Начислено за период', color: '#ff7900', values: [2.35,2.85,4.7,2.8,3.5,1.8,4.6,4.2,2.6,2.9,1.38] },
  { name: 'Оплачено за период', color: '#6aa53a', values: [1.9,3.3,2.1,4.55,3.15,3.95,1.8,3,3.9,3.45,2.08] },
  { name: 'Просроченная задолженность', color: '#ef6169', values: [.36,.43,.62,.51,.44,.2,.9,1.25,.85,.53,.4] },
  { name: 'Неиспользованный аванс', color: '#e9ad30', values: [.55,.48,.43,.3,.28,.17,.12,.1,.2,.28,.33] },
  { name: 'Доступный кредитный лимит', color: '#209bd5', values: [3.65,3.9,3.1,2.95,2.9,4.05,1.65,.6,1.9,2.5,3.2] },
];
function Metric({ label, value, tone = '' }: { label: string; value: string; tone?: string }) {
  return <div className={'cs-metric '+tone}><span>{label}</span><strong>{value}</strong></div>;
}
function Block({ title, aside, children }: { title?: string; aside?: ReactNode; children: ReactNode }) {
  return <section className="cs-block"><header>{title && <h3>{title}</h3>}{aside}</header>{children}</section>;
}
function Plan({ title, total, done, currency = false }: { title: string; total: number; done: number; currency?: boolean }) {
  const percentage = done/total*100;
  const format = (value: number) => currency ? rubles(value) : value.toLocaleString('ru-RU');
  return <section className="cs-plan"><h4>{title}</h4><div className="cs-plan-values">{[['Всего',total,100],['Сделано',done,percentage],['Осталось',total-done,100-percentage]].map(([label,value,percent])=><div key={label}><span>{label}</span><strong>{format(Number(value))}</strong><small>{Number(percent).toLocaleString('ru-RU',{maximumFractionDigits:1})}% {label==='Всего'?'плана':''}</small></div>)}</div><progress aria-label={title+' — выполнено'} max={total} value={done}/></section>;
}
export default function CounterpartySettlements({ companyId }: { companyId: string }) {
  const openingBalance = -1111111;
  const accrued = 1380000;
  const paid = 2080000;
  const unbilledWork = 65432;
  const creditLimit = 3000000;
  const operationalBalance = openingBalance - accrued + paid - unbilledWork;
  const balanceWithLimit = operationalBalance + creditLimit;
  const remainingLimit = creditLimit + operationalBalance;
  const usedLimitPercent = Math.max(0,Math.min(100,(creditLimit-remainingLimit)/creditLimit*100));
  const percent = (value: number) => value.toLocaleString('ru-RU',{maximumFractionDigits:1})+'%';
  const signedRubles = (value: number) => (value >= 0 ? '+' : '') + rubles(value);
  const balanceTone = (value: number) => value >= 0 ? 'positive' : 'negative';
  const [contracts,setContracts] = useState<Contract[]>([]);
  const [contractId,setContractId] = useState('');
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  useEffect(()=>{
    const controller = new AbortController();
    setLoading(true); setError(''); setContracts([]); setContractId('');
    Promise.all(['client','partner'].map(type=>request<Contract[]>('/bff/contracts?type='+type+'&companyId='+encodeURIComponent(companyId),{signal:controller.signal})))
      .then(groups=>{
        if(controller.signal.aborted)return;
        const rows = [...new Map(groups.flat().map(row=>[row.id,row])).values()].sort((a,b)=>(b.date || '').localeCompare(a.date || '') || (a.number || '').localeCompare(b.number || '', 'ru', {numeric:true}));
        const active = rows.filter(row=>row.isActive);
        setContracts(rows); setContractId(active.length===1?active[0].id:'');
      })
      .catch(error=>{if(!controller.signal.aborted)setError(error.message);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[companyId]);
  const selected = contracts.find(contract=>contract.id===contractId);
  const singleActive = contracts.filter(contract=>contract.isActive).length===1;
  const contractName = selected ? selected.name || selected.number || 'Договор без наименования' : 'Все договоры контрагента';
  const optionName = (contract: Contract) => [contract.name || 'Договор',contract.number ? '№ '+contract.number : '',contract.date ? 'от '+new Date(contract.date).toLocaleDateString('ru-RU') : ''].filter(Boolean).join(' · ');
  const [dateFrom,setDateFrom] = useState(()=>currentMonthDate());
  const [dateTo,setDateTo] = useState(()=>currentMonthDate(true));
  const [visible,setVisible] = useState(series.map(()=>true));
  const id = useId();
  const from = parsePeriodDate(dateFrom), to = parsePeriodDate(dateTo);
  const invalidPeriod = !from || !to || from>to;
  const noData = !!from && !!to && (from>'2026-11-30' || to<'2026-11-01');
  return <div className="cs-dashboard">
    <Block aside={<div className="cs-report-selectors"><div className="cs-date-range" role="group" aria-label="Отчётный период"><label>Период с<PeriodDateInput label="Отчётный период с" value={dateFrom} onChange={setDateFrom}/></label><label>по<PeriodDateInput label="Отчётный период по" value={dateTo} onChange={setDateTo}/></label></div><label className="cs-contract-lookup">Договор<select aria-label="Договор для взаиморасчётов" value={contractId} disabled={loading || !!error || singleActive} onChange={event=>setContractId(event.target.value)}>{!singleActive && <option value="">{loading?'Загрузка договоров…':'Все договоры контрагента'}</option>}{contracts.filter(contract=>!singleActive || contract.isActive).map(contract=><option key={contract.id} value={contract.id}>{optionName(contract)}</option>)}</select></label></div>}>
      {error ? <div className="cs-selected-contract"><p role="alert">Не удалось загрузить список договоров. {error}</p></div> : !loading && contracts.length===0 && <div className="cs-selected-contract"><p>У контрагента нет доступных договоров.</p></div>}
    </Block>
    <section className="cs-block" aria-label="Финансовые показатели за период">
      <header><h3>Финансовые показатели и сальдо</h3></header>
      <div className="cs-body">{invalidPeriod ? <p role="alert">Укажите даты в формате ДД.ММ.ГГГГ. Дата «По» должна быть не раньше даты «С».</p> : noData ? <div className="cs-empty">За выбранный период данные отсутствуют.</div> : <>
        <div className="cs-metrics cs-period-metrics"><Metric label="Сальдо на начало периода" value={signedRubles(openingBalance)} tone={balanceTone(openingBalance)}/><Metric label="Начислено" value={rubles(accrued)} tone="blue"/><Metric label="Оплачено" value={rubles(paid)} tone="positive"/><Metric label="Наработка" value={rubles(unbilledWork)} tone="orange"/></div>
        <div className="cs-metrics cs-period-metrics cs-operational-metrics"><Metric label="Оперативное сальдо" value={signedRubles(operationalBalance)} tone={balanceTone(operationalBalance)}/><Metric label="Оперативное сальдо с учётом лимита" value={signedRubles(balanceWithLimit)} tone={balanceTone(balanceWithLimit)}/><Metric label="Лимит дебиторской задолженности" value={rubles(creditLimit)} tone="purple"/><Metric label="Остаток лимита" value={signedRubles(remainingLimit)} tone={balanceTone(remainingLimit)}/><div className="cs-limit-utilization"><progress aria-label="Использовано лимита по оперативному сальдо" max={100} value={usedLimitPercent}/><div className="cs-progress-labels"><span>Использовано {percent(usedLimitPercent)}</span><span>Доступно {percent(100-usedLimitPercent)}</span></div></div></div>
        <span className="cs-period-status">● Период не закрыт</span>
        <div className="cs-metrics cs-period-metrics"><Metric label="Доля оплаты" value="150,7%"/><Metric label="Сальдо за период" value={'+'+rubles(1800000)} tone="positive"/><Metric label="Вагоносутки" value="1 187"/></div>
        <div className="cs-sales"><h4>План продаж</h4><div className="cs-plans"><Plan title="В вагонах" total={170} done={78}/><Plan title="В рублях" total={3400000} done={1380000} currency/></div></div>
        <p className="cs-note">Демонстрационные планы и выполнение за ноябрь 2026 года. Расчёт за произвольный диапазон дат пока не подключён.</p>
      </>}</div>
    </section>
    <Block title="Финансовые показатели и сальдо по договору" aside={<span className="cs-note">{contractName}</span>}>
      <div className="cs-body"><h4>Показатели контрагента</h4><div className="cs-metrics"><Metric label="Текущее сальдо" value={rubles(-1800000)} tone="negative"/><Metric label="Лимит дебиторской задолженности" value={rubles(5000000)} tone="orange"/><Metric label="Доступный лимит" value={rubles(3200000)} tone="positive"/></div><progress aria-label="Использовано кредитного лимита" value={36} max={100}/><div className="cs-progress-labels"><span>Использовано 36%</span><span>Доступно 64%</span></div></div>
      <div className="cs-body cs-divider"><h4>{selected?'Показатели договора':'Показатели по всем договорам'}</h4><div className="cs-contract-caption"><strong>{contractName}</strong><p className="cs-note">Демонстрационные показатели за 2026 год. Выбор договора пока меняет область просмотра; расчёт по данным SLP не подключён.</p></div><div className="cs-metrics"><Metric label={selected?'Сальдо договора':'Сальдо по всем договорам'} value={rubles(-4402720)} tone="negative"/><Metric label="Выставлено" value={rubles(14449920)} tone="blue"/><Metric label="Оплачено" value={rubles(10047200)} tone="positive"/></div></div>
      <div className="cs-body cs-divider"><div className="cs-chart-heading"><h4>Динамика сальдо · 2026</h4><span className="cs-note">Выберите показатели для отображения</span></div><div className="cs-legend">{series.map((item,index)=><label key={item.name}><input type="checkbox" checked={visible[index]} onChange={()=>setVisible(current=>current.map((value,i)=>i===index?!value:value))}/><i style={{background:item.color}}/>{item.name}</label>)}</div>
        <div className="cs-chart"><svg viewBox="0 0 800 310" role="img" aria-labelledby={id+'-title '+id+'-desc'}><title id={id+'-title'}>Демонстрационная динамика сальдо за 2026 год</title><desc id={id+'-desc'}>Суммы в миллионах рублей. За декабрь данные отсутствуют. Линии можно скрыть с помощью флажков над графиком.</desc>
          {[0,1,2,3,4,5].map(value=><g key={value}><line x1="55" x2="765" y1={260-value*44} y2={260-value*44} stroke="#e4edf1"/><text x="45" y={264-value*44} textAnchor="end">{value} млн</text></g>)}
          <rect x="749" y="40" width="26" height="220" fill="#f3f6f7"/><line x1="750" x2="750" y1="40" y2="260" stroke="#c9d8df" strokeDasharray="4 4"/>
          {months.map((month,index)=><text key={month} x={55+index*64} y="290" textAnchor="middle">{month}</text>)}
          {series.map((item,index)=>visible[index] && <g key={item.name}><polyline fill="none" stroke={item.color} strokeWidth="2.5" points={item.values.map((value,i)=>`${55+i*64},${260-value*44}`).join(' ')}/>{item.values.map((value,i)=><circle key={i} cx={55+i*64} cy={260-value*44} r={i===10?5:3.5} fill={item.color} stroke="white" strokeWidth="1.5"><title>{months[i]}: {item.name} — {rubles(Math.round(value*1000000))}</title></circle>)}</g>)}
        </svg></div><div className="cs-progress-labels"><span>● Ноябрь — период не закрыт</span><span>○ Декабрь — данные отсутствуют</span></div>
      </div>
    </Block>
    <Block title="Условия сотрудничества" aside={<span className="cs-note">Контроль исполнения условий</span>}><dl className="cs-conditions"><div><dt>Задержка оплаты</dt><dd className="positive">Нет</dd></div><div><dt>Запросов на увеличение лимита</dt><dd>1</dd></div><div><dt>Нарушение условий перевозки</dt><dd>4</dd></div></dl></Block>
  </div>;
}
