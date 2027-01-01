# Code and voices from others

| What | Where it ends up | Licence |
| --- | --- | --- |
| [BloodKit](https://github.com/rastreus/bloodkit) | `kit/` is a modified copy | MIT, `BLOODKIT-LICENSE` |
| [Blood](https://github.com/anomalyco/blood) 0.0.28: its standard library and the `html`, `md`, `objc`, `xml` and `zip` packages | Compiled into the app and the web page | MIT, `BLOOD-LICENSE`; parts from others in `BLOOD-NOTICES.md` and `UNICODE-LICENSE.txt` |
| [Phonon's runtime](https://github.com/gradium-ai/xn-ptts) | `engine/ptts-cpu.patch` changes its source; compiled into the app. The web page brings along the `phonon-tts` package. | MIT or Apache 2.0, `PHONON-LICENSE-MIT` and `PHONON-LICENSE-APACHE` |
| [audio.cpp](https://github.com/0xShug0/audio.cpp) | Fetched by `engine/build.sh` and compiled into the app | Apache 2.0 |
| [PDF.js](https://github.com/mozilla/pdf.js) | The web page brings it along | Apache 2.0 |
| [Phonon 31M](https://huggingface.co/gradium/phonon-31m-en) and [ZONOS3-Mini](https://huggingface.co/Zyphra/ZONOS3-Mini) | The voices; downloaded by whoever uses the app or the page | Apache 2.0 |

`web/build.sh` puts all licence texts the web page needs, including those inside `phonon-tts` and PDF.js, into `licences.txt` next to it.
