import { chromium } from 'playwright-core';

export async function launchBrowser({graphics=false}={}) {
  const channel=process.env.REVIEW_BROWSER??'chrome';
  return chromium.launch({
    headless:true,timeout:120000,
    ...(channel!=='chromium'?{channel}:{}),
    args:['--disable-background-networking','--disable-extensions','--no-first-run',
      ...(graphics?['--enable-unsafe-swiftshader']:[])]
  });
}
