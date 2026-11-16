import { useEffect, useId, useState, type ReactNode } from 'react';
import { CalendarDays } from 'lucide-react';
import { request } from './api';
import { requestAgreements } from './agreements-api';
import type { Contract } from './Contracts';
import './counterparty-settlements.css';

const rubles = (value: number) => value.toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2}) + ' ₽';
type OpeningOperation = {operTypeId:number;code:string|null;name:string|null;operationCount:number;summaWithNds:number};
type PeriodMovement = {paid:number;accrued:number;fines:number;net:number;operations:{code:string;name:string|null;operationCount:number;sourceAmount:number;signedAmount:number}[]};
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
  const [opening,setOpening] = useState<{key:string;value:number;operations:OpeningOperation[];movement:PeriodMovement;unbilledWork:number;unbilledOperationCount:number;invoicedWork:number;invoicedWorkRouteCount:number}|null>(null);
  const [openingError,setOpeningError] = useState<{key:string;message:string}|null>(null);
  const creditLimit = 3000000;
  const percent = (value: number) => value.toLocaleString('ru-RU',{maximumFractionDigits:1})+'%';
  const signedRubles = (value: number|null) => value===null?'—':(value >= 0 ? '+' : '') + rubles(value===0?0:value);
  const balanceTone = (value: number|null) => value===null?'':value >= 0 ? 'positive' : 'negative';
  const [contracts,setContracts] = useState<Contract[]>([]);
  const [contractId,setContractId] = useState('');
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  useEffect(()=>{
    const controller = new AbortController();
    setLoading(true); setError(''); setContracts([]); setContractId('');
    Promise.all(['client','partner'].map(type=>requestAgreements('/bff/agreements?type='+type+'&companyId='+encodeURIComponent(companyId),{signal:controller.signal})))
      .then(groups=>{
        if(controller.signal.aborted)return;
        const rows = [...new Map(groups.flat().map(row=>[row.id,row])).values()].sort((a,b)=>(b.date || '').localeCompare(a.date || '') || (a.number || '').localeCompare(b.number || '', 'ru', {numeric:true}));
        const active = rows.filter(row=>row.isActive);
        setContracts(rows); setContractId(active.length===1?active[0].id:rows.some(row=>row.type==='client')?'__all_client':rows.some(row=>row.type==='partner')?'__all_partner':'');
      })
      .catch(error=>{if(!controller.signal.aborted)setError(error.message);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[companyId]);
  const selected = contracts.find(contract=>contract.id===contractId);
  const groupType=contractId==='__all_client'?'client':contractId==='__all_partner'?'partner':null;
  const singleActive = contracts.filter(contract=>contract.isActive).length===1;
  const contractName = selected ? selected.name || selected.number || 'Договор без наименования' : groupType==='client'?'Все договоры организации перевозок':groupType==='partner'?'Все договоры с экспедиторами':'Нет договоров';
  const optionName = (contract: Contract) => [contract.name || 'Договор',contract.number ? '№ '+contract.number : '',contract.date ? 'от '+new Date(contract.date).toLocaleDateString('ru-RU') : ''].filter(Boolean).join(' · ');
  const [dateFrom,setDateFrom] = useState(()=>currentMonthDate());
  const [dateTo,setDateTo] = useState(()=>currentMonthDate(true));
  const [visible,setVisible] = useState(series.map(()=>true));
  const id = useId();
  const from = parsePeriodDate(dateFrom), to = parsePeriodDate(dateTo);
  const invalidPeriod = !from || !to || from>to;
  const noData = !!from && !!to && (from>'2026-11-30' || to<'2026-11-01');
  const openingKey = companyId+'|'+contractId+'|'+from+'|'+to;
  const openingBalance = opening?.key===openingKey?opening.value:null;
  const balanceError = openingError?.key===openingKey?openingError.message:'';
  useEffect(()=>{
    if(!from || !to || from>to || loading || error)return;
    const controller=new AbortController();
    setOpening(null);setOpeningError(null);
    request<{rublesWithNds:number;contractCount:number;linkedContractCount:number;operations?:OpeningOperation[];movement:PeriodMovement;unbilledWork:number;unbilledOperationCount:number;invoicedWork:number;invoicedWorkRouteCount:number}>(
      '/bff/settlements/opening-balance?companyId='+encodeURIComponent(companyId)+'&before='+from+'&through='+to+
      (groupType?'&type='+groupType:contractId?'&contractId='+encodeURIComponent(contractId):''),{signal:controller.signal})
      .then(data=>{
        if(controller.signal.aborted)return;
        if(data.linkedContractCount<data.contractCount)throw new Error('Часть договоров не связана с ASUVP_RAT. Полное начальное сальдо недоступно.');
        if(!Number.isFinite(data.rublesWithNds))throw new Error('Не удалось получить сумму начального сальдо.');
        if(!data.movement || ![data.movement.paid,data.movement.accrued,data.movement.fines,data.movement.net].every(Number.isFinite))throw new Error('Не удалось получить движения отчётного периода.');
        if(!Number.isFinite(data.unbilledWork) || !Number.isInteger(data.unbilledOperationCount) || data.unbilledOperationCount<0)throw new Error('Не удалось получить наработку за период.');
        if(!Number.isFinite(data.invoicedWork) || !Number.isInteger(data.invoicedWorkRouteCount) || data.invoicedWorkRouteCount<0)throw new Error('Не удалось получить наработку в актах.');
        setOpening({key:openingKey,value:data.rublesWithNds,operations:data.operations ?? [],movement:data.movement,unbilledWork:data.unbilledWork,unbilledOperationCount:data.unbilledOperationCount,invoicedWork:data.invoicedWork,invoicedWorkRouteCount:data.invoicedWorkRouteCount});
      }).catch(error=>{if(!controller.signal.aborted)setOpeningError({key:openingKey,message:error.message});});
    return()=>controller.abort();
  },[companyId,contractId,groupType,from,to,loading,error,openingKey]);
  const movement=opening?.key===openingKey?opening.movement:null;
  const unbilledWork=opening?.key===openingKey?opening.unbilledWork:null;
  const invoicedWork=opening?.key===openingKey?opening.invoicedWork:null;
  const paid=movement?.paid ?? null;
  const totalAccrued=movement===null?null:movement.accrued+movement.fines;
  const remainingWork = unbilledWork===null || invoicedWork===null?null:unbilledWork-invoicedWork;
  const periodNet = movement===null || unbilledWork===null || invoicedWork===null?null:
    movement.paid-movement.accrued-movement.fines-unbilledWork+invoicedWork;
  const operationalBalance = openingBalance===null || periodNet===null?null:openingBalance+periodNet;
  const balanceWithLimit = operationalBalance===null?null:operationalBalance+creditLimit;
  const remainingLimit = operationalBalance===null?null:operationalBalance>=0?creditLimit:creditLimit+operationalBalance;
  const usedLimitPercent = remainingLimit===null?null:Math.max(0,Math.min(100,(creditLimit-remainingLimit)/creditLimit*100));
  return <div className="cs-dashboard">
    <Block aside={<div className="cs-report-selectors"><div className="cs-date-range" role="group" aria-label="Отчётный период"><label>Период с<PeriodDateInput label="Отчётный период с" value={dateFrom} onChange={setDateFrom}/></label><label>по<PeriodDateInput label="Отчётный период по" value={dateTo} onChange={setDateTo}/></label></div><label className="cs-contract-lookup">Договор<select aria-label="Договор для взаиморасчётов" value={contractId} disabled={loading || !!error || singleActive} onChange={event=>setContractId(event.target.value)}>{loading && <option value="">Загрузка договоров…</option>}{!loading && contracts.length===0 && <option value="">Нет договоров</option>}{!singleActive && contracts.some(row=>row.type==='client') && <option value="__all_client">Все договоры организации перевозок</option>}{!singleActive && contracts.some(row=>row.type==='partner') && <option value="__all_partner">Все договоры с экспедиторами</option>}{contracts.filter(contract=>!singleActive || contract.isActive).map(contract=><option key={contract.id} value={contract.id}>{optionName(contract)}</option>)}</select></label></div>}>
      {error ? <div className="cs-selected-contract"><p role="alert">Не удалось загрузить список договоров. {error}</p></div> : !loading && contracts.length===0 && <div className="cs-selected-contract"><p>У контрагента нет доступных договоров.</p></div>}
    </Block>
    <section className="cs-block" aria-label="Финансовые показатели за период">
      <header><h3>Финансовые показатели и сальдо</h3></header>
      <div className="cs-body">{invalidPeriod ? <p role="alert">Укажите даты в формате ДД.ММ.ГГГГ. Дата «По» должна быть не раньше даты «С».</p> : <>
        {balanceError?<p role="alert">{balanceError}</p>:openingBalance===null && !error?<p role="status">Расчёт сальдо на начало периода…</p>:null}
        <div className="cs-metrics cs-period-metrics"><Metric label="Сальдо на начало периода" value={signedRubles(openingBalance)} tone={balanceTone(openingBalance)}/><Metric label="Начислено" value={totalAccrued===null?'—':rubles(Math.abs(totalAccrued))} tone="blue"/><Metric label="Оплачено" value={paid===null?'—':rubles(Math.abs(paid))} tone={balanceTone(paid)}/><Metric label="Наработка" value={remainingWork===null?'—':rubles(Math.abs(remainingWork))} tone="orange"/></div>
        {openingBalance!==null && opening?.key===openingKey && <details className="cs-opening-breakdown" key={openingKey}><summary>Операции, участвующие в начальном сальдо</summary>{opening.operations.length===0?<p>Операций до начала периода нет.</p>:<div className="cs-breakdown-scroll"><table><thead><tr><th>Вид операции</th><th>Количество</th><th>Сумма с НДС</th></tr></thead><tbody>{opening.operations.map(operation=><tr key={operation.operTypeId}><td>{operation.name || 'Вид операции № '+operation.operTypeId}</td><td>{operation.operationCount.toLocaleString('ru-RU')}</td><td className={balanceTone(operation.summaWithNds)}>{signedRubles(operation.summaWithNds)}</td></tr>)}</tbody><tfoot><tr><th>Итого — сальдо на начало периода</th><td>{opening.operations.reduce((sum,operation)=>sum+operation.operationCount,0).toLocaleString('ru-RU')}</td><td className={balanceTone(openingBalance)}>{signedRubles(openingBalance)}</td></tr></tfoot></table></div>}</details>}
        {movement && unbilledWork!==null && <details className="cs-opening-breakdown" key={'movement-'+openingKey}><summary>Движение периода: платежи, акты, штрафы, наработка</summary><div className="cs-breakdown-scroll"><table><thead><tr><th>Вид операции</th><th>Количество</th><th>Влияние на сальдо</th></tr></thead><tbody>{movement.operations.map(operation=><tr key={operation.code}><td>{operation.name || operation.code}</td><td>{operation.operationCount.toLocaleString('ru-RU')}</td><td className={balanceTone(operation.signedAmount)}>{signedRubles(operation.signedAmount)}</td></tr>)}<tr><td>Наработка</td><td>{opening?.unbilledOperationCount.toLocaleString('ru-RU')}</td><td className={balanceTone(-unbilledWork)}>{signedRubles(-unbilledWork)}</td></tr><tr><td>Наработка в актах</td><td>{opening?.invoicedWorkRouteCount.toLocaleString('ru-RU')}</td><td className={balanceTone(invoicedWork)}>{signedRubles(invoicedWork)}</td></tr></tbody><tfoot><tr><th colSpan={2}>Изменение сальдо за период</th><td className={balanceTone(periodNet)}>{signedRubles(periodNet)}</td></tr></tfoot></table></div></details>}
        <div className="cs-metrics cs-period-metrics cs-operational-metrics"><Metric label="Оперативное сальдо" value={signedRubles(operationalBalance)} tone={balanceTone(operationalBalance)}/><Metric label="Оперативное сальдо с учётом лимита" value={signedRubles(balanceWithLimit)} tone={balanceTone(balanceWithLimit)}/><Metric label="Лимит дебиторской задолженности" value={rubles(creditLimit)} tone="purple"/><Metric label="Остаток лимита" value={signedRubles(remainingLimit)} tone={balanceTone(remainingLimit)}/><div className="cs-limit-utilization">{usedLimitPercent!==null && <><progress aria-label="Использовано лимита по оперативному сальдо" max={100} value={usedLimitPercent}/><div className="cs-progress-labels"><span>Использовано {percent(usedLimitPercent)}</span><span>Доступно {percent(100-usedLimitPercent)}</span></div></>}</div></div>
        {noData?<div className="cs-empty">За выбранный период данные отсутствуют.</div>:<>
        <span className="cs-period-status">● Период не закрыт</span>
        <div className="cs-metrics cs-period-metrics"><Metric label="Доля оплаты" value="150,7%"/><Metric label="Сальдо за период" value={'+'+rubles(1800000)} tone="positive"/><Metric label="Вагоносутки" value="1 187"/></div>
        <div className="cs-sales"><h4>План продаж</h4><div className="cs-plans"><Plan title="В вагонах" total={170} done={78}/><Plan title="В рублях" total={3400000} done={1380000} currency/></div></div>
        <p className="cs-note">Демонстрационные планы и выполнение за ноябрь 2026 года. Расчёт за произвольный диапазон дат пока не подключён.</p>
        </>}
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
