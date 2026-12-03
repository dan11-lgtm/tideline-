import asyncio, json, math, time, sys, re
from urllib.parse import urlparse, parse_qs
from playwright.async_api import async_playwright
T0 = (int(time.time()) // 3600) * 3600 - 3*86400
N = 24*11
def tide(t, ph):
    h = (t)/3600.0
    return 0.62*math.cos(2*math.pi*h/12.4206 + ph) + 0.15*math.cos(2*math.pi*h/12.0 + ph+1) + 0.12*math.cos(2*math.pi*h/23.934 + ph)
def wx(lat, lon):
    t = [T0 + i*3600 for i in range(N)]
    return {"latitude": lat, "longitude": lon, "hourly": {"time": t,
      "pressure_msl": [1015 + 4*math.sin(i/30.0) for i in range(N)],
      "wind_speed_10m": [8 + 10*abs(math.sin(i/9.0)) for i in range(N)],
      "wind_direction_10m": [120]*N, "wind_gusts_10m": [20]*N,
      "cloud_cover": [40]*N, "precipitation": [0.2 if i%37==0 else 0 for i in range(N)],
      "temperature_2m": [24 + 4*math.sin((i%24-9)/24*2*math.pi) for i in range(N)]}}
def mar(lat, lon):
    t = [T0 + i*3600 for i in range(N)]
    ph = (lon-153)*0.5
    return {"latitude": lat, "longitude": lon, "hourly": {"time": t,
      "wave_height": [1.1 + 0.9*abs(math.sin(i/40.0)) for i in range(N)], "wave_period": [9]*N, "wave_direction": [100]*N,
      "sea_surface_temperature": [24.5]*N, "sea_level_height_msl": [round(tide(x, ph),3) for x in t]}}
async def handle(route):
    u = urlparse(route.request.url); q = parse_qs(u.query)
    lats = [float(x) for x in q['latitude'][0].split(',')]; lons = [float(x) for x in q['longitude'][0].split(',')]
    f = mar if 'marine' in u.netloc else wx
    body = [f(a,b) for a,b in zip(lats,lons)]
    await route.fulfill(status=200, content_type='application/json', body=json.dumps(body if len(body)>1 else body[0]), headers={"Access-Control-Allow-Origin":"*"})
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width":390,"height":844}, device_scale_factor=2, geolocation={"latitude":-27.53,"longitude":153.25}, permissions=["geolocation"], timezone_id="Australia/Brisbane")
        page = await ctx.new_page()
        page.on("pageerror", lambda e: errs.append("pageerror: "+str(e)))
        page.on("console", lambda m: errs.append("console: "+m.text) if m.type=="error" else None)
        await page.route(re.compile(r".*open-meteo\.com.*"), handle)
        await page.route(re.compile(r".*(data\.qld\.gov\.au|spatial).*"), lambda r: r.abort())
        await page.route(re.compile(r".*(tile|arcgisonline|fonts\.g).*"), lambda r: r.abort())
        async def cdn(route):
            u = route.request.url
            f = '/tmp/vend/alpinejs-3.14.1/dist/cdn.min.js' if 'alpinejs' in u else '/tmp/vend/leaflet-1.9.4/dist/leaflet.css' if u.endswith('.css') else '/tmp/vend/leaflet-1.9.4/dist/leaflet.js'
            await route.fulfill(path=f, content_type='text/css' if f.endswith('.css') else 'application/javascript')
        await page.route(re.compile(r".*cdnjs.*"), cdn)
        await page.goto("http://localhost:8765/index.html")
        await page.wait_for_timeout(6000)
        n = await page.locator("section >> nth=0 >> .card.pick").count()
        print("best cards:", n)
        await page.screenshot(path="test/s_best.png", full_page=False)
        # sanity: barra never listed, flinders never listed
        txt = " ".join(await page.locator("section >> nth=0 >> .card.pick").all_inner_texts())
        print("barra listed:", "Barramundi" in txt, "| Flinders listed:", "Flinders" in txt)
        await page.locator(".card.pick").first.click(); await page.wait_for_timeout(800)
        await page.screenshot(path="test/s_spot.png", full_page=False)
        await page.locator(".sheet").evaluate("e=>e.scrollTo(0,700)"); await page.wait_for_timeout(300)
        await page.screenshot(path="test/s_spot2.png")
        await page.locator(".sheet header .ib").click()
        await page.locator("nav.tabs button >> nth=1").click(); await page.wait_for_timeout(1000)
        await page.screenshot(path="test/s_spots.png")
        await page.locator("nav.tabs button >> nth=2").click(); await page.wait_for_timeout(500)
        await page.screenshot(path="test/s_species.png")
        await page.locator("nav.tabs button >> nth=3").click(); await page.wait_for_timeout(300)
        await page.locator("input[type=number]").fill("38")
        await page.locator("select[x-model='lf.kept']").select_option("1")
        await page.locator(".btn", has_text="Save catch").click(); await page.wait_for_timeout(400)
        warn = await page.locator("section:visible p[style*='bad']").inner_text()
        print("undersize flathead kept warning:", warn)
        await page.locator("input[type=number]").fill("52"); await page.locator(".btn", has_text="Save catch").click(); await page.wait_for_timeout(500)
        print("catches:", await page.locator("section:visible .card.row").count())
        await page.screenshot(path="test/s_log.png", full_page=True)
        await page.locator("nav.tabs button >> nth=4").click(); await page.wait_for_timeout(300)
        await page.screenshot(path="test/s_more.png", full_page=True)
        # dark mode
        await page.emulate_media(color_scheme="dark"); await page.locator("nav.tabs button >> nth=0").click(); await page.wait_for_timeout(300)
        await page.screenshot(path="test/s_best_dark.png")
        # offline reload uses cache
        await page.unroute(re.compile(r".*open-meteo\.com.*")); await page.route(re.compile(r".*open-meteo\.com.*"), lambda r: r.abort())
        await page.reload(); await page.wait_for_timeout(4000)
        print("cards after reload with API down:", await page.locator(".card.pick").count())
        await b.close()
    print("ERRORS:", errs[:10] if errs else "none")
if __name__ == "__main__": asyncio.run(main())
