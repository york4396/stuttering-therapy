import { chromium } from 'playwright'
const browser = await chromium.launch({channel:'chrome',headless:true})
const page=await browser.newPage({locale:'zh-CN'})
page.on('pageerror', console.log)
page.on('console', m=> { if(m.type()==='error') console.log(m.text()) })
await page.goto(process.argv[2] || 'http://127.0.0.1:5173')
const shot = async (name,w,h)=> {
  await page.setViewportSize({width:w,height:h})
  await page.waitForTimeout(300)
  await page.screenshot({path:'/tmp/manman-'+name+'.png',fullPage:true})
}
await shot('desktop',1440,944)
await shot('small',390,844)
await shot('tablet',820,920)
await page.getByText('开始练习',{exact:true}).first().click()
await shot('practice',1280,900)
await shot('practice-mobile',375,768)
await browser.close()
