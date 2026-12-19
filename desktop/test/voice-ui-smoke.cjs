const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
(async () => {
  const fixture = process.env.ADAPTIVE_TEST_WAV;
  if (!fixture) throw new Error('Set ADAPTIVE_TEST_WAV to a synthetic PCM WAV');
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'relayfield-voice-'));
  const instance = await electron.launch({ args: [path.join(__dirname,'..'), '--user-data-dir=' + data] });
  try {
    const page = await instance.firstWindow();
    await page.getByRole('heading',{name:'今天，想推进什么？'}).waitFor();
    // Inject a real Web Audio media stream; never use the physical microphone.
    await page.evaluate(async bytes => {
      navigator.mediaDevices.getUserMedia = async () => {
        const audio = new AudioContext({sampleRate:16000});
        await audio.resume();
        const decoded = await audio.decodeAudioData(Uint8Array.from(bytes).buffer);
        const source = audio.createBufferSource();
        source.buffer = decoded;
        const destination = audio.createMediaStreamDestination();
        source.connect(destination);
        source.start(audio.currentTime + .4);
        window.fixtureAudio = audio;
        return destination.stream;
      };
    }, Array.from(fs.readFileSync(fixture)));
    await page.getByRole('button',{name:'录音'}).click();
    await page.getByText('停止录音',{exact:true}).waitFor();
    await page.waitForTimeout(4500);
    await page.getByRole('button',{name:'录音'}).click();
    await page.waitForFunction(()=>!document.querySelector('#mic').disabled,{},{timeout:30000});
    const answer=await page.locator('#message').inputValue();
    assert.match(answer,/blue|button/i);
    console.log('synthetic Web Audio stream to real ASR to composer passed:',answer);
    await page.evaluate(()=>window.fixtureAudio.close());
  } finally { await instance.close(); fs.rmSync(data, { recursive: true, force: true }); }
})().catch(e=>{console.error(e.message);process.exitCode=1});
