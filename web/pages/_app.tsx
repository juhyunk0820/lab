import type { AppProps } from "next/app";
// Same global styles, in the same order, as app/layout.tsx: catalog-read mode renders /projects and /blog here.
import "@/public/fonts/pretendard/pretendard.css";
import "@/app/silver.css";
import "@/app/bright-lab.css";

export default function CatalogApp({ Component, pageProps }: AppProps) {
  return <Component {...pageProps} />;
}
