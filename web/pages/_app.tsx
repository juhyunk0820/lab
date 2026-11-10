import type { AppProps } from "next/app";
import "@/app/silver.css";

export default function CatalogApp({ Component, pageProps }: AppProps) {
  return <Component {...pageProps} />;
}
