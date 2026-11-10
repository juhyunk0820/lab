import { Html, Head, Main, NextScript } from "next/document";
import { STUDIO_SHELL_CSS, STUDIO_THEME_INIT } from "@/lib/studio-shell";

export default function CatalogDocument() {
  return <Html lang="ko" data-theme="light">
    <Head><link rel="icon" href="/icon.svg" /><script dangerouslySetInnerHTML={{ __html: STUDIO_THEME_INIT }} />
      <style data-studio-shell dangerouslySetInnerHTML={{ __html: STUDIO_SHELL_CSS }} /></Head>
    <body><Main /><NextScript /></body>
  </Html>;
}
