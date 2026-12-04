import styles from "./KisDeskDemo.module.css";

const symbols = [
  "kr:^KS11", "kr:^KQ11", "us:^IXIC", "us:^DJI", "us:^GSPC",
  "kr:005930.KS", "kr:000660.KS", "us:AAPL", "us:MSFT",
];
const quoteWidget = new URL("https://esi-trade.vercel.app/chart/embed/ticker");
quoteWidget.searchParams.set("symbols", symbols.join(","));
quoteWidget.searchParams.set("theme", "dark");

// Verified regular-session closes. Keep the exchange-local date with each set.
const markets = [
  {
    name: "국내",
    date: "2026-12-04",
    sources: [{ name: "YTN", href: "https://www.ytn.co.kr/_ln/0102_202612041539454287" }],
    quotes: [
      { name: "KOSPI", close: "5,241.55", change: "−5.01%", href: "https://stock.naver.com/domestic/index/KOSPI/price" },
      { name: "KOSDAQ", close: "711.39", change: "−5.92%", href: "https://stock.naver.com/domestic/index/KOSDAQ/price" },
      { name: "삼성전자", close: "188,800원", change: "−6.07%", href: "https://stock.naver.com/domestic/stock/005930/price" },
      { name: "SK하이닉스", close: "1,253,000원", change: "−6.28%", href: "https://stock.naver.com/domestic/stock/000660/price" },
    ],
  },
  {
    name: "미국",
    date: "2026-12-03",
    sources: [
      { name: "Portfolio Terminal", href: "https://portfolio-terminal.com/markets/stock-market-close/december-3-2026" },
      { name: "Stock Analysis · AAPL", href: "https://stockanalysis.com/stocks/aapl/history/" },
      { name: "Stock Analysis · MSFT", href: "https://stockanalysis.com/stocks/msft/history/" },
    ],
    quotes: [
      { name: "나스닥 종합", close: "24,773.02", change: "+0.34%", href: "https://www.tradingview.com/symbols/NASDAQ-IXIC/" },
      { name: "다우존스", close: "51,156.87", change: "−0.20%", href: "https://www.tradingview.com/symbols/DJ-DJI/" },
      { name: "S&P 500", close: "7,405.98", change: "+0.06%", href: "https://www.tradingview.com/symbols/SP-SPX/" },
      { name: "Apple", close: "346.85 USD", change: "−1.17%", href: "https://www.tradingview.com/symbols/NASDAQ-AAPL/" },
      { name: "Microsoft", close: "467.11 USD", change: "−1.98%", href: "https://www.tradingview.com/symbols/NASDAQ-MSFT/" },
    ],
  },
];

export default function KisMarketQuotes() {
  return <section className={styles.marketQuotes} aria-labelledby="kis-market-heading">
    <h3 id="kis-market-heading">시장 시세</h3>
    <p className={styles.caption}>esi 제공 · 일봉 기준 자동 갱신 · 거래소 시세와 시차가 있을 수 있습니다.</p>
    <iframe
      className={styles.quoteWidget}
      src={quoteWidget.href}
      title="코스피·코스닥·미국 3대 지수와 보유 예시 종목 시세"
      height={48}
      loading="lazy"
      referrerPolicy="no-referrer"
      sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
    />
    <p className={styles.caption}>KS11 코스피 · KQ11 코스닥 · IXIC 나스닥 종합 · DJI 다우존스 · GSPC S&amp;P 500</p>
    <details className={styles.quoteDetails}>
      <summary>확인한 종가와 시세 원문</summary>
      <p className={styles.caption}>표는 거래소 현지 날짜를 표시한 정규장 종가입니다. 지수나 종목을 누르면 최신 시세를 새 탭에서 봅니다.</p>
      {markets.map(market => <section className={styles.quoteMarket} key={market.name}>
        <div className={styles.quoteMarketHeader}>
          <h4>{market.name} · <time dateTime={market.date}>{market.date}</time></h4>
          <span className={styles.quoteSources}>종가 출처 {market.sources.map(source =>
            <a href={source.href} target="_blank" rel="noreferrer" key={source.href}>{source.name}</a>)}</span>
        </div>
        <dl className={styles.tickers}>{market.quotes.map(quote => <div key={quote.name}>
          <dt><a href={quote.href} target="_blank" rel="noreferrer">{quote.name} <span aria-hidden="true">↗</span></a></dt>
          <dd>{quote.close}<small>{quote.change}</small></dd>
        </div>)}</dl>
      </section>)}
    </details>
  </section>;
}
