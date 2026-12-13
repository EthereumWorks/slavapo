"""Живые цифры мода Railroader для страниц: подписчики и возраст мода — из открытого Steam API (оценок и комментариев там нет; на страницах они вписаны руками).

    python site_src/stats.py [куда.json]      — по умолчанию site/stats.json

Пишет и сами числа (raw), и готовые к показу строки: число подписчиков округлено вниз до тысяч, чтобы текст на странице никогда не завышал. Если Steam не ответил, остаются прежние значения из файла.
Этот же файл раз в сутки запускает задача GitHub в репозитории сайта (.github/workflows/steam-stats.yml) — только стандартная библиотека.
"""
import datetime as dt
import json
import sys
import urllib.parse
import urllib.request
from pathlib import Path

MOD = '3774360904'
UA = {'User-Agent': 'Mozilla/5.0 (compatible; resume-stats/1.0)'}
EN = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
RU = ['ноль', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять', 'десять', 'одиннадцать', 'двенадцать']
NB = ' '


def get(url, data=None):
    req = urllib.request.Request(url, data=urllib.parse.urlencode(data).encode() if data else None, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode('utf-8', 'replace')


def fetch(old):
    raw = dict(old.get('raw', {}))
    d = json.loads(get('https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/',
                       {'itemcount': 1, 'publishedfileids[0]': MOD}))['response']['publishedfiledetails'][0]
    raw.update(subs=int(d['subscriptions']), lifetime=int(d['lifetime_subscriptions']), favorited=int(d['favorited']),
               views=int(d['views']), created=int(d['time_created']))
    return raw


def show(raw, today):
    def n(v, step): return v // step * step
    def en(v): return f'{v:,}'
    def ru(v): return f'{v:,}'.replace(',', NB)
    s = {'checked': today.isoformat(), 'raw': raw}
    subs = n(raw['subs'], 1000)
    s.update(subs=en(subs), subs_ru=ru(subs), subs_k=f'{subs // 1000}K', subs_n=subs)
    days = (today - dt.datetime.fromtimestamp(raw['created'], dt.timezone.utc).date()).days
    m = int(days / 30.44) + 1                                         # «меньше чем за m месяцев» — всегда правда
    s['months'] = EN[m] if m < len(EN) else str(m)
    w = RU[m] if m < len(RU) else str(m)
    s['months_ru'] = w + NB + ('месяц' if m % 10 == 1 and m % 100 != 11 else 'месяца' if m % 10 in (2, 3, 4) and m % 100 not in (12, 13, 14) else 'месяцев')
    return s


def update(path):
    path = Path(path)
    old = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
    try:
        raw = fetch(old)
    except Exception as e:
        if not old: raise
        print('Steam не ответил, цифры прежние:', e); return old
    s = show(raw, dt.datetime.now(dt.timezone.utc).date())
    path.write_text(json.dumps(s, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    return s


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / 'site' / 'stats.json'
    s = update(out)
    print(out, s['checked'], 'подписчиков', s['raw']['subs'], '→', s['subs'], '| меньше чем за', s['months'], 'months')
