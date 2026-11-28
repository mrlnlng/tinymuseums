
### defold cold (n=5)
| metric | r1 | r2 | r3 | r4 | r5 | median |
|---|---|---|---|---|---|---|
| visible ready ms (first frame within 12 grey levels of idle scene) | 2181 | 2200 | 2120 | 2213 | 2207 | **2200** |
| settled ms (within 3 grey levels) | 2181 | 2200 | 2120 | 2213 | 2207 | **2200** |
| bytes before first swipe total | 11632980 | 11632980 | 11632980 | 11632980 | 11632980 | **11632980** |
| bytes@ready total | 5005299 | 5005299 | 5005299 | 5005299 | 5005299 | **5005299** |
| bytes@ready wasm | 3027120 | 3027120 | 3027120 | 3027120 | 3027120 | **3027120** |
| bytes@ready js | 319082 | 319082 | 319082 | 319082 | 319082 | **319082** |
| bytes@ready archive | 1649076 | 1649076 | 1649076 | 1649076 | 1649076 | **1649076** |
| bytes@ready images | 0 | 0 | 0 | 0 | 0 | **0** |
| bytes@ready other | 10021 | 10021 | 10021 | 10021 | 10021 | **10021** |
| bytes@bay1 shown total | 11632980 | 11632980 | 11632980 | 11632980 | 11632980 | **11632980** |
| bytes@bay1 shown wasm | 3027120 | 3027120 | 3027120 | 3027120 | 3027120 | **3027120** |
| bytes@bay1 shown js | 319082 | 319082 | 319082 | 319082 | 319082 | **319082** |
| bytes@bay1 shown archive | 1649076 | 1649076 | 1649076 | 1649076 | 1649076 | **1649076** |
| bytes@bay1 shown images | 6627681 | 6627681 | 6627681 | 6627681 | 6627681 | **6627681** |
| bytes@bay1 shown other | 10021 | 10021 | 10021 | 10021 | 10021 | **10021** |
| bytes end of run total | 11632980 | 11632980 | 11632980 | 11632980 | 11632980 | **11632980** |
| swipe->first changed frame ms (from first pointermove) | 33 | 29 | - | 31 | 31 | **31** |
| pointerdown->first move ms (queue delay, excluded) | 198 | 183 | 156 | 185 | 190 | **185** |
| first painting shown, ms from nav (pixel) | 15074 | 15046 | 14344 | 15059 | 15215 | **15059** |
|   ... ms after walk start (first pointerdown) | 5399 | 5381 | 4644 | 5347 | 5480 | **5381** |
|   ... ms after arrival (3rd swipe up) | 855 | 847 | 930 | 848 | 871 | **855** |
| piece response end ms from nav (proxy) | 2213 | 2229 | 2141 | 2248 | 2227 | **2227** |
| walk p50 ms | 33 | 33 | 33 | 33 | 17 | **33** |
| walk p95 ms | 33 | 33 | 33 | 33 | 50 | **33** |
| walk frames/3s | 117 | 120 | 116 | 115 | 147 | **117** |
| JS heap used MB (performance.memory) | 15 | 14 | 15 | 15 | 15 | **15** |
| CDP JSHeapUsed MB | 3 | 3 | 3 | 3 | 3 | **3** |
canvas A [[780, 1688], [780, 1688]] wasm heap [268435456, 268435456] tmArt [[3419, 3419, 4179, 4179], [3473, 3477, 4235, 4235]] frame box [195, 422] errors 0

### legacy cold (n=5)
| metric | r1 | r2 | r3 | r4 | r5 | median |
|---|---|---|---|---|---|---|
| visible ready ms (first frame within 12 grey levels of idle scene) | 6746 | 6910 | 6812 | 7208 | 7190 | **6910** |
| settled ms (within 3 grey levels) | 10263 | 10309 | 10091 | 10408 | 10402 | **10309** |
| bytes before first swipe total | 5360424 | 5350676 | 5164634 | 5454370 | 5249492 | **5350676** |
| bytes@ready total | 5249492 | 5263900 | 5164634 | 5454370 | 5249492 | **5249492** |
| bytes@ready wasm | 0 | 0 | 0 | 0 | 0 | **0** |
| bytes@ready js | 492812 | 492812 | 492812 | 492812 | 492812 | **492812** |
| bytes@ready archive | 0 | 0 | 0 | 0 | 0 | **0** |
| bytes@ready images | 1599818 | 1614226 | 1514960 | 1804696 | 1599818 | **1599818** |
| bytes@ready other | 3156862 | 3156862 | 3156862 | 3156862 | 3156862 | **3156862** |
| bytes@bay1 shown total | 6212943 | 6109249 | 6212943 | 6212943 | 6118997 | **6212943** |
| bytes@bay1 shown wasm | 0 | 0 | 0 | 0 | 0 | **0** |
| bytes@bay1 shown js | 492812 | 492812 | 492812 | 492812 | 492812 | **492812** |
| bytes@bay1 shown archive | 0 | 0 | 0 | 0 | 0 | **0** |
| bytes@bay1 shown images | 2413037 | 2309343 | 2413037 | 2413037 | 2319091 | **2413037** |
| bytes@bay1 shown other | 3307094 | 3307094 | 3307094 | 3307094 | 3307094 | **3307094** |
| bytes end of run total | 6374058 | 6270364 | 6374058 | 6374058 | 6374058 | **6374058** |
| swipe->first changed frame ms (from first pointermove) | 78 | 78 | 86 | 69 | 121 | **78** |
| pointerdown->first move ms (queue delay, excluded) | 282 | 239 | 224 | 228 | 351 | **239** |
| first painting shown, ms from nav (pixel) | 19766 | 19925 | 19579 | 19383 | 19943 | **19766** |
|   ... ms after walk start (first pointerdown) | 7875 | 7579 | 7590 | 7368 | 7692 | **7590** |
|   ... ms after arrival (3rd swipe up) | 546 | 561 | 538 | 523 | 548 | **546** |
| piece response end ms from nav (proxy) | 13388 | 13765 | 13408 | 13420 | 14031 | **13420** |
| walk p50 ms | 50 | 50 | 50 | 50 | 50 | **50** |
| walk p95 ms | 67 | 50 | 50 | 50 | 67 | **50** |
| walk frames/3s | 61 | 76 | 75 | 76 | 71 | **75** |
| JS heap used MB (performance.memory) | 14 | 22 | 22 | 16 | 16 | **16** |
| CDP JSHeapUsed MB | 11 | 13 | 13 | 13 | 13 | **13** |
canvas A [[487, 1055], [390, 844]] wasm heap [None, None] tmArt [None, None] frame box [195, 422] errors 0

### defold warm (n=5)
| metric | r1 | r2 | r3 | r4 | r5 | median |
|---|---|---|---|---|---|---|
| visible ready ms (first frame within 12 grey levels of idle scene) | 2155 | 2181 | 2059 | 2215 | 2290 | **2181** |
| settled ms (within 3 grey levels) | 2155 | 2181 | 2059 | 2215 | 2290 | **2181** |
| bytes before first swipe total | 4200 | 4200 | 4200 | 4200 | 4200 | **4200** |
| bytes@ready total | 3000 | 3000 | 3000 | 3000 | 3000 | **3000** |
| bytes@ready wasm | 300 | 300 | 300 | 300 | 300 | **300** |
| bytes@ready js | 900 | 900 | 900 | 900 | 900 | **900** |
| bytes@ready archive | 1500 | 1500 | 1500 | 1500 | 1500 | **1500** |
| bytes@ready images | 0 | 0 | 0 | 0 | 0 | **0** |
| bytes@ready other | 300 | 300 | 300 | 300 | 300 | **300** |
| bytes@bay1 shown total | 4200 | 4200 | 4200 | 4200 | 4200 | **4200** |
| bytes@bay1 shown wasm | 300 | 300 | 300 | 300 | 300 | **300** |
| bytes@bay1 shown js | 900 | 900 | 900 | 900 | 900 | **900** |
| bytes@bay1 shown archive | 1500 | 1500 | 1500 | 1500 | 1500 | **1500** |
| bytes@bay1 shown images | 1200 | 1200 | 1200 | 1200 | 1200 | **1200** |
| bytes@bay1 shown other | 300 | 300 | 300 | 300 | 300 | **300** |
| bytes end of run total | 4200 | 4200 | 4200 | 4200 | 4200 | **4200** |
| swipe->first changed frame ms (from first pointermove) | - | 33 | 33 | 53 | 32 | **33** |
| pointerdown->first move ms (queue delay, excluded) | 156 | 161 | 176 | 199 | 198 | **176** |
| first painting shown, ms from nav (pixel) | 14229 | 14886 | 14969 | 14808 | 15144 | **14886** |
|   ... ms after walk start (first pointerdown) | 4506 | 5200 | 5233 | 5162 | 5389 | **5200** |
|   ... ms after arrival (3rd swipe up) | 892 | 842 | 838 | 894 | 831 | **842** |
| piece response end ms from nav (proxy) | 2173 | 2196 | 2076 | 2234 | 2308 | **2196** |
| walk p50 ms | 33 | 33 | 33 | 33 | 33 | **33** |
| walk p95 ms | 33 | 33 | 50 | 33 | 50 | **33** |
| walk frames/3s | 115 | 120 | 111 | 118 | 110 | **115** |
| JS heap used MB (performance.memory) | 15 | 15 | 14 | 15 | 15 | **15** |
| CDP JSHeapUsed MB | 3 | 3 | 2 | 3 | 3 | **3** |
canvas A [[780, 1688], [780, 1688]] wasm heap [268435456, 268435456] tmArt [[3390, 3390, 4158, 4158], [3430, 3432, 4207, 4210]] frame box [195, 422] errors 0

### legacy warm (n=5)
| metric | r1 | r2 | r3 | r4 | r5 | median |
|---|---|---|---|---|---|---|
| visible ready ms (first frame within 12 grey levels of idle scene) | 7232 | 7016 | 7200 | 7754 | 8016 | **7232** |
| settled ms (within 3 grey levels) | 11898 | 12070 | 10584 | 11886 | 11766 | **11886** |
| bytes before first swipe total | 480518 | 481118 | 480518 | 479918 | 479918 | **480518** |
| bytes@ready total | 479918 | 481118 | 479318 | 479918 | 479918 | **479918** |
| bytes@ready wasm | 0 | 0 | 0 | 0 | 0 | **0** |
| bytes@ready js | 0 | 0 | 0 | 0 | 0 | **0** |
| bytes@ready archive | 0 | 0 | 0 | 0 | 0 | **0** |
| bytes@ready images | 9900 | 11100 | 9300 | 9900 | 9900 | **9900** |
| bytes@ready other | 470018 | 470018 | 470018 | 470018 | 470018 | **470018** |
| bytes@bay1 shown total | 522446 | 523046 | 522446 | 521846 | 522446 | **522446** |
| bytes@bay1 shown wasm | 0 | 0 | 0 | 0 | 0 | **0** |
| bytes@bay1 shown js | 0 | 0 | 0 | 0 | 0 | **0** |
| bytes@bay1 shown archive | 0 | 0 | 0 | 0 | 0 | **0** |
| bytes@bay1 shown images | 11100 | 11700 | 11100 | 10500 | 11100 | **11100** |
| bytes@bay1 shown other | 511346 | 511346 | 511346 | 511346 | 511346 | **511346** |
| bytes end of run total | 523046 | 523646 | 523046 | 522446 | 523046 | **523046** |
| swipe->first changed frame ms (from first pointermove) | 68 | 55 | 54 | 62 | 57 | **57** |
| pointerdown->first move ms (queue delay, excluded) | 210 | 208 | 185 | 205 | 214 | **208** |
| first painting shown, ms from nav (pixel) | 19734 | 19655 | 19716 | 20667 | 20598 | **19734** |
|   ... ms after walk start (first pointerdown) | 6965 | 7000 | 6893 | 7584 | 7371 | **7000** |
|   ... ms after arrival (3rd swipe up) | 531 | 550 | 488 | 548 | 524 | **531** |
| piece response end ms from nav (proxy) | 14138 | 13967 | 14149 | 14426 | 14588 | **14149** |
| walk p50 ms | 50 | 50 | 50 | 50 | 50 | **50** |
| walk p95 ms | 50 | 50 | 67 | 67 | 67 | **67** |
| walk frames/3s | 77 | 76 | 72 | 70 | 66 | **72** |
| JS heap used MB (performance.memory) | 15 | 18 | 15 | 15 | 14 | **15** |
| CDP JSHeapUsed MB | 12 | 15 | 12 | 12 | 11 | **12** |
canvas A [[390, 844], [390, 844]] wasm heap [None, None] tmArt [None, None] frame box [195, 422] errors 0
