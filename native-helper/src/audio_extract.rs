use std::ffi::c_void;
use std::fs::File;
use std::io::{BufWriter, Write};
use std::os::windows::ffi::OsStrExt;
use std::path::Path;
use std::ptr;

use windows_sys::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};

#[repr(C)]
#[derive(Clone, Copy)]
struct Guid {
    data1: u32,
    data2: u16,
    data3: u16,
    data4: [u8; 8],
}

const MF_MT_MAJOR_TYPE: Guid = Guid {
    data1: 0x48eba18e,
    data2: 0xf8c9,
    data3: 0x4687,
    data4: [0xbf, 0x11, 0x0a, 0x74, 0xc9, 0xf9, 0x6a, 0x8f],
};
const MF_MT_SUBTYPE: Guid = Guid {
    data1: 0xf7e34c9a,
    data2: 0x42e8,
    data3: 0x4714,
    data4: [0xb7, 0x4b, 0xcb, 0x29, 0xd7, 0x2c, 0x35, 0xe5],
};
const MF_MEDIA_TYPE_AUDIO: Guid = Guid {
    data1: 0x73647561,
    data2: 0x0000,
    data3: 0x0010,
    data4: [0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71],
};
const MF_AUDIO_FORMAT_PCM: Guid = Guid {
    data1: 0x00000001,
    data2: 0x0000,
    data3: 0x0010,
    data4: [0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71],
};
const MF_MT_AUDIO_NUM_CHANNELS: Guid = Guid {
    data1: 0x37e48bf5,
    data2: 0x645e,
    data3: 0x4c5b,
    data4: [0x89, 0xde, 0xad, 0xa9, 0xe2, 0x9b, 0x69, 0x6a],
};
const MF_MT_AUDIO_SAMPLES_PER_SECOND: Guid = Guid {
    data1: 0x5faeeae7,
    data2: 0x0290,
    data3: 0x4c31,
    data4: [0x9e, 0x8a, 0xc5, 0x34, 0xf6, 0x8d, 0x9d, 0xba],
};
const MF_MT_AUDIO_AVG_BYTES_PER_SECOND: Guid = Guid {
    data1: 0x1aab75c8,
    data2: 0xcfef,
    data3: 0x451c,
    data4: [0xab, 0x95, 0xac, 0x03, 0x4b, 0x8e, 0x17, 0x31],
};
const MF_MT_AUDIO_BLOCK_ALIGNMENT: Guid = Guid {
    data1: 0x322de230,
    data2: 0x9eeb,
    data3: 0x43bd,
    data4: [0xab, 0x7a, 0xff, 0x41, 0x22, 0x51, 0x54, 0x1d],
};
const MF_MT_AUDIO_BITS_PER_SAMPLE: Guid = Guid {
    data1: 0xf2deb57f,
    data2: 0x40fa,
    data3: 0x4764,
    data4: [0xaa, 0x33, 0xed, 0x4f, 0x2d, 0x1f, 0xf6, 0x69],
};

const MF_SOURCE_READER_ALL_STREAMS: u32 = 0xFFFFFFFE;
const MF_SOURCE_READER_FIRST_AUDIO_STREAM: u32 = 0xFFFFFFFD;
const MF_SOURCE_READERF_ENDOFSTREAM: u32 = 0x00000002;
const MF_VERSION: u32 = 0x00020070;

type CoInitExFn = unsafe extern "system" fn(*mut c_void, u32) -> i32;
type CoUninitFn = unsafe extern "system" fn();
type MfStartupFn = unsafe extern "system" fn(u32, u32) -> i32;
type MfShutdownFn = unsafe extern "system" fn() -> i32;
type MfCreateMediaTypeFn = unsafe extern "system" fn(*mut *mut c_void) -> i32;
type MfCreateSourceReaderFromUrlFn =
    unsafe extern "system" fn(*const u16, *mut c_void, *mut *mut c_void) -> i32;

unsafe fn com_vtable(obj: *mut c_void) -> *const *const c_void {
    *(obj as *const *const *const c_void)
}

unsafe fn com_release(obj: *mut c_void) {
    if obj.is_null() {
        return;
    }
    let f: unsafe extern "system" fn(*mut c_void) -> u32 =
        std::mem::transmute(*com_vtable(obj).add(2));
    f(obj);
}

unsafe fn attr_get_u32(obj: *mut c_void, key: &Guid) -> Option<u32> {
    let f: unsafe extern "system" fn(*mut c_void, *const Guid, *mut u32) -> i32 =
        std::mem::transmute(*com_vtable(obj).add(7));
    let mut val = 0u32;
    if f(obj, key as *const Guid, &mut val) >= 0 {
        Some(val)
    } else {
        None
    }
}

unsafe fn attr_set_u32(obj: *mut c_void, key: &Guid, val: u32) -> i32 {
    let f: unsafe extern "system" fn(*mut c_void, *const Guid, u32) -> i32 =
        std::mem::transmute(*com_vtable(obj).add(21));
    f(obj, key as *const Guid, val)
}

unsafe fn attr_set_guid(obj: *mut c_void, key: &Guid, val: &Guid) -> i32 {
    let f: unsafe extern "system" fn(*mut c_void, *const Guid, *const Guid) -> i32 =
        std::mem::transmute(*com_vtable(obj).add(24));
    f(obj, key as *const Guid, val as *const Guid)
}

unsafe fn reader_set_stream_selection(reader: *mut c_void, stream: u32, select: i32) -> i32 {
    let f: unsafe extern "system" fn(*mut c_void, u32, i32) -> i32 =
        std::mem::transmute(*com_vtable(reader).add(4));
    f(reader, stream, select)
}

unsafe fn reader_get_current_media_type(
    reader: *mut c_void,
    stream: u32,
    out_type: *mut *mut c_void,
) -> i32 {
    let f: unsafe extern "system" fn(*mut c_void, u32, *mut *mut c_void) -> i32 =
        std::mem::transmute(*com_vtable(reader).add(6));
    f(reader, stream, out_type)
}

unsafe fn reader_set_current_media_type(
    reader: *mut c_void,
    stream: u32,
    media_type: *mut c_void,
) -> i32 {
    let f: unsafe extern "system" fn(*mut c_void, u32, *mut u32, *mut c_void) -> i32 =
        std::mem::transmute(*com_vtable(reader).add(7));
    f(reader, stream, ptr::null_mut(), media_type)
}

unsafe fn reader_read_sample(
    reader: *mut c_void,
    stream: u32,
    out_flags: *mut u32,
    out_sample: *mut *mut c_void,
) -> i32 {
    let f: unsafe extern "system" fn(
        *mut c_void,
        u32,
        u32,
        *mut u32,
        *mut u32,
        *mut i64,
        *mut *mut c_void,
    ) -> i32 = std::mem::transmute(*com_vtable(reader).add(9));
    let mut actual_idx = 0u32;
    let mut ts = 0i64;
    f(
        reader,
        stream,
        0,
        &mut actual_idx,
        out_flags,
        &mut ts,
        out_sample,
    )
}

unsafe fn sample_convert_to_contiguous_buffer(
    sample: *mut c_void,
    out_buf: *mut *mut c_void,
) -> i32 {
    let f: unsafe extern "system" fn(*mut c_void, *mut *mut c_void) -> i32 =
        std::mem::transmute(*com_vtable(sample).add(41));
    f(sample, out_buf)
}

unsafe fn buffer_lock(
    buf: *mut c_void,
    out_ptr: *mut *mut u8,
    out_max: *mut u32,
    out_cur: *mut u32,
) -> i32 {
    let f: unsafe extern "system" fn(*mut c_void, *mut *mut u8, *mut u32, *mut u32) -> i32 =
        std::mem::transmute(*com_vtable(buf).add(3));
    f(buf, out_ptr, out_max, out_cur)
}

unsafe fn buffer_unlock(buf: *mut c_void) -> i32 {
    let f: unsafe extern "system" fn(*mut c_void) -> i32 =
        std::mem::transmute(*com_vtable(buf).add(4));
    f(buf)
}

fn to_wide_null(s: &str) -> Vec<u16> {
    Path::new(s)
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

unsafe fn load_dll(name: &str) -> *mut c_void {
    let w = to_wide_null(name);
    LoadLibraryW(w.as_ptr())
}

unsafe fn get_proc(dll: *mut c_void, sym: &[u8]) -> Option<*const c_void> {
    GetProcAddress(dll, sym.as_ptr()).map(|f| f as *const c_void)
}

const STFT_N: usize = 512;
const STFT_HOP: usize = 128; // 75% overlap, Hann-squared COLA sum == 1.5 exactly
const STFT_BINS: usize = STFT_N / 2 + 1;

fn fft_radix2(re: &mut [f32; STFT_N], im: &mut [f32; STFT_N], inverse: bool) {
    let mut j = 0usize;
    for i in 1..STFT_N {
        let mut bit = STFT_N >> 1;
        while j & bit != 0 {
            j ^= bit;
            bit >>= 1;
        }
        j ^= bit;
        if i < j {
            re.swap(i, j);
            im.swap(i, j);
        }
    }
    let sign = if inverse { 1.0f32 } else { -1.0f32 };
    let mut len = 2usize;
    while len <= STFT_N {
        let ang = sign * 2.0 * std::f32::consts::PI / (len as f32);
        let wlen_re = ang.cos();
        let wlen_im = ang.sin();
        let half = len >> 1;
        let mut i = 0usize;
        while i < STFT_N {
            let mut w_re = 1.0f32;
            let mut w_im = 0.0f32;
            for k in 0..half {
                let u_re = re[i + k];
                let u_im = im[i + k];
                let v_re = re[i + k + half] * w_re - im[i + k + half] * w_im;
                let v_im = re[i + k + half] * w_im + im[i + k + half] * w_re;
                re[i + k] = u_re + v_re;
                im[i + k] = u_im + v_im;
                re[i + k + half] = u_re - v_re;
                im[i + k + half] = u_im - v_im;
                let next_re = w_re * wlen_re - w_im * wlen_im;
                let next_im = w_re * wlen_im + w_im * wlen_re;
                w_re = next_re;
                w_im = next_im;
            }
            i += len;
        }
        len <<= 1;
    }
    if inverse {
        let inv_n = 1.0f32 / (STFT_N as f32);
        for i in 0..STFT_N {
            re[i] *= inv_n;
            im[i] *= inv_n;
        }
    }
}

struct VocalIsolator {
    hann: [f32; STFT_N],
    in_l: Vec<f32>,
    in_r: Vec<f32>,
    ola: [f32; STFT_N],
    noise_floor: [f32; STFT_BINS],
    prev_gain: [f32; STFT_BINS],
    frame_count: u64,
}

impl VocalIsolator {
    fn new() -> Self {
        let mut hann = [0.0f32; STFT_N];
        for i in 0..STFT_N {
            let s = (std::f32::consts::PI * (i as f32) / (STFT_N as f32)).sin();
            hann[i] = s;
        }
        Self {
            hann,
            in_l: Vec::with_capacity(STFT_N * 4),
            in_r: Vec::with_capacity(STFT_N * 4),
            ola: [0.0f32; STFT_N],
            noise_floor: [0.0f32; STFT_BINS],
            prev_gain: [1.0f32; STFT_BINS],
            frame_count: 0,
        }
    }

    fn process_stereo(&mut self, l: &[f32], r: &[f32], out_pcm: &mut Vec<u8>) -> u64 {
        self.in_l.extend_from_slice(l);
        self.in_r.extend_from_slice(r);
        let mut emitted = 0u64;
        let mut offset = 0usize;

        let mut mid_re = [0.0f32; STFT_N];
        let mut mid_im = [0.0f32; STFT_N];
        let mut side_re = [0.0f32; STFT_N];
        let mut side_im = [0.0f32; STFT_N];

        while offset + STFT_N <= self.in_l.len() {
            for i in 0..STFT_N {
                let w = self.hann[i];
                let lv = self.in_l[offset + i];
                let rv = self.in_r[offset + i];
                mid_re[i] = 0.5 * (lv + rv) * w;
                mid_im[i] = 0.0;
                side_re[i] = 0.5 * (lv - rv) * w;
                side_im[i] = 0.0;
            }

            fft_radix2(&mut mid_re, &mut mid_im, false);
            fft_radix2(&mut side_re, &mut side_im, false);

            for k in 0..STFT_BINS {
                let m_pow = mid_re[k] * mid_re[k] + mid_im[k] * mid_im[k];
                let s_pow = side_re[k] * side_re[k] + side_im[k] * side_im[k];

                // 1. Cut sub-bass BGM rumble (< 85Hz: bins 0..2 at 31.25Hz/bin)
                let band_g = if k <= 2 {
                    0.08f32
                } else if k == 3 {
                    0.55f32
                } else {
                    1.0f32
                };

                // 2. Stereo Mid/Side center-vocal Wiener mask (attenuates wide stereo BGM/reverb)
                let center_g = (m_pow / (m_pow + 2.2 * s_pow + 1e-9)).clamp(0.08, 1.0);
                let post_pow = m_pow * center_g * center_g;

                // 3. Slow minimum-statistics stationary BGM/noise floor tracker
                if self.frame_count == 0 {
                    self.noise_floor[k] = post_pow;
                } else if post_pow < self.noise_floor[k] {
                    self.noise_floor[k] = 0.84 * self.noise_floor[k] + 0.16 * post_pow;
                } else {
                    // Gently rise (~1.5s tracking window) so fading BGM doesn't lock floor too low
                    self.noise_floor[k] = (self.noise_floor[k] * 1.0045).min(post_pow);
                }

                let spec_g = ((post_pow - 0.82 * self.noise_floor[k]) / (post_pow + 1e-9))
                    .clamp(0.18, 1.0);

                // 4. Temporal smoothing to eliminate musical-noise warble
                let target_g = band_g * center_g * spec_g;
                let g = 0.42 * self.prev_gain[k] + 0.58 * target_g;
                self.prev_gain[k] = g;

                mid_re[k] *= g;
                mid_im[k] *= g;
                if k > 0 && k < STFT_N / 2 {
                    let mirror = STFT_N - k;
                    mid_re[mirror] *= g;
                    mid_im[mirror] *= g;
                }
            }
            self.frame_count += 1;

            fft_radix2(&mut mid_re, &mut mid_im, true);

            // Synthesis Hann window + overlap-add (COLA factor = 1.5 for 75% Hann-squared)
            for i in 0..STFT_N {
                self.ola[i] += mid_re[i] * self.hann[i];
            }
            for i in 0..STFT_HOP {
                let v = (self.ola[i] / 1.5).clamp(-1.0, 1.0);
                let s16 = (v * 32767.0).round().clamp(-32768.0, 32767.0) as i16;
                out_pcm.extend_from_slice(&s16.to_le_bytes());
                emitted += 1;
            }
            // Shift overlap-add buffer left by STFT_HOP
            self.ola.copy_within(STFT_HOP..STFT_N, 0);
            for i in (STFT_N - STFT_HOP)..STFT_N {
                self.ola[i] = 0.0;
            }
            offset += STFT_HOP;
        }

        if offset > 0 {
            self.in_l.drain(0..offset);
            self.in_r.drain(0..offset);
        }
        emitted
    }

    fn flush(&mut self, out_pcm: &mut Vec<u8>) -> u64 {
        let pad = [0.0f32; STFT_N];
        self.process_stereo(&pad, &pad, out_pcm)
    }
}

pub fn run_extract_audio(input_path: &str, output_pcm_path: &str, vocal_isolation: bool) -> i32 {
    unsafe {
        let ole32 = load_dll("ole32.dll");
        let mfplat = load_dll("mfplat.dll");
        let mfreadwrite = load_dll("mfreadwrite.dll");
        if ole32.is_null() || mfplat.is_null() || mfreadwrite.is_null() {
            return 2;
        }

        let Some(p_co_init) = get_proc(ole32, b"CoInitializeEx\0") else { return 3 };
        let Some(p_co_uninit) = get_proc(ole32, b"CoUninitialize\0") else { return 3 };
        let Some(p_mf_start) = get_proc(mfplat, b"MFStartup\0") else { return 3 };
        let Some(p_mf_shut) = get_proc(mfplat, b"MFShutdown\0") else { return 3 };
        let Some(p_mf_mt) = get_proc(mfplat, b"MFCreateMediaType\0") else { return 3 };
        let Some(p_mf_reader) = get_proc(mfreadwrite, b"MFCreateSourceReaderFromURL\0") else {
            return 3;
        };

        let co_init: CoInitExFn = std::mem::transmute(p_co_init);
        let co_uninit: CoUninitFn = std::mem::transmute(p_co_uninit);
        let mf_startup: MfStartupFn = std::mem::transmute(p_mf_start);
        let mf_shutdown: MfShutdownFn = std::mem::transmute(p_mf_shut);
        let mf_create_media_type: MfCreateMediaTypeFn = std::mem::transmute(p_mf_mt);
        let mf_create_reader: MfCreateSourceReaderFromUrlFn = std::mem::transmute(p_mf_reader);

        let hr_co = co_init(ptr::null_mut(), 0); // COINIT_MULTITHREADED
        let co_initialized = hr_co >= 0;

        if mf_startup(MF_VERSION, 0) < 0 {
            if co_initialized {
                co_uninit();
            }
            return 4;
        }

        let wide_in = to_wide_null(input_path);
        let mut reader: *mut c_void = ptr::null_mut();
        let hr_reader = mf_create_reader(wide_in.as_ptr(), ptr::null_mut(), &mut reader);
        if hr_reader < 0 || reader.is_null() {
            mf_shutdown();
            if co_initialized {
                co_uninit();
            }
            return 5;
        }

        let _ = reader_set_stream_selection(reader, MF_SOURCE_READER_ALL_STREAMS, 0);
        if reader_set_stream_selection(reader, MF_SOURCE_READER_FIRST_AUDIO_STREAM, 1) < 0 {
            com_release(reader);
            mf_shutdown();
            if co_initialized {
                co_uninit();
            }
            return 6;
        }

        // Request exact 16kHz PCM from Windows Media Foundation:
        // - Standard mode: 1-channel Mono
        // - Vocal isolation mode: 2-channel Stereo so STFT Mid/Side can separate center vocals from wide BGM
        let want_ch: u32 = if vocal_isolation { 2 } else { 1 };
        let mut direct_16k = false;
        let mut req_type: *mut c_void = ptr::null_mut();
        if mf_create_media_type(&mut req_type) >= 0 && !req_type.is_null() {
            let _ = attr_set_guid(req_type, &MF_MT_MAJOR_TYPE, &MF_MEDIA_TYPE_AUDIO);
            let _ = attr_set_guid(req_type, &MF_MT_SUBTYPE, &MF_AUDIO_FORMAT_PCM);
            let _ = attr_set_u32(req_type, &MF_MT_AUDIO_NUM_CHANNELS, want_ch);
            let _ = attr_set_u32(req_type, &MF_MT_AUDIO_SAMPLES_PER_SECOND, 16000);
            let _ = attr_set_u32(req_type, &MF_MT_AUDIO_BITS_PER_SAMPLE, 16);
            let _ = attr_set_u32(req_type, &MF_MT_AUDIO_BLOCK_ALIGNMENT, want_ch * 2);
            let _ = attr_set_u32(req_type, &MF_MT_AUDIO_AVG_BYTES_PER_SECOND, 16000 * want_ch * 2);
            if reader_set_current_media_type(
                reader,
                MF_SOURCE_READER_FIRST_AUDIO_STREAM,
                req_type,
            ) >= 0
            {
                direct_16k = true;
            }
            com_release(req_type);
        }

        // Fallback: ask for generic 16-bit PCM at native rate/channels and mixdown+resample in Rust
        if !direct_16k {
            let mut fallback_type: *mut c_void = ptr::null_mut();
            if mf_create_media_type(&mut fallback_type) < 0 || fallback_type.is_null() {
                com_release(reader);
                mf_shutdown();
                if co_initialized {
                    co_uninit();
                }
                return 7;
            }
            let _ = attr_set_guid(fallback_type, &MF_MT_MAJOR_TYPE, &MF_MEDIA_TYPE_AUDIO);
            let _ = attr_set_guid(fallback_type, &MF_MT_SUBTYPE, &MF_AUDIO_FORMAT_PCM);
            let _ = attr_set_u32(fallback_type, &MF_MT_AUDIO_BITS_PER_SAMPLE, 16);
            let hr_fb = reader_set_current_media_type(
                reader,
                MF_SOURCE_READER_FIRST_AUDIO_STREAM,
                fallback_type,
            );
            com_release(fallback_type);
            if hr_fb < 0 {
                com_release(reader);
                mf_shutdown();
                if co_initialized {
                    co_uninit();
                }
                return 8;
            }
        }

        let mut actual_type: *mut c_void = ptr::null_mut();
        let mut src_rate = 16000u32;
        let mut src_ch = 1u32;
        let mut src_bits = 16u32;
        if reader_get_current_media_type(
            reader,
            MF_SOURCE_READER_FIRST_AUDIO_STREAM,
            &mut actual_type,
        ) >= 0
            && !actual_type.is_null()
        {
            if let Some(r) = attr_get_u32(actual_type, &MF_MT_AUDIO_SAMPLES_PER_SECOND) {
                if r > 0 {
                    src_rate = r;
                }
            }
            if let Some(c) = attr_get_u32(actual_type, &MF_MT_AUDIO_NUM_CHANNELS) {
                if c > 0 {
                    src_ch = c;
                }
            }
            if let Some(b) = attr_get_u32(actual_type, &MF_MT_AUDIO_BITS_PER_SAMPLE) {
                if b > 0 {
                    src_bits = b;
                }
            }
            com_release(actual_type);
        }

        let out_file = match File::create(output_pcm_path) {
            Ok(f) => f,
            Err(_) => {
                com_release(reader);
                mf_shutdown();
                if co_initialized {
                    co_uninit();
                }
                return 9;
            }
        };
        let mut writer = BufWriter::with_capacity(256 * 1024, out_file);
        let mut total_out_samples: u64 = 0;

        // Streaming linear resampler state (when src_rate != 16000)
        let ratio = (src_rate as f64) / 16000.0;
        let mut resample_pos: f64 = 0.0;
        let mut mono_buf: Vec<i16> = Vec::with_capacity(16384);
        let mut left_buf: Vec<f32> = Vec::with_capacity(16384);
        let mut right_buf: Vec<f32> = Vec::with_capacity(16384);
        let mut rs_left: Vec<f32> = Vec::with_capacity(16384);
        let mut rs_right: Vec<f32> = Vec::with_capacity(16384);
        let mut out_bytes: Vec<u8> = Vec::with_capacity(16384);
        let mut isolator = if vocal_isolation {
            Some(VocalIsolator::new())
        } else {
            None
        };

        loop {
            let mut flags = 0u32;
            let mut sample: *mut c_void = ptr::null_mut();
            let hr = reader_read_sample(
                reader,
                MF_SOURCE_READER_FIRST_AUDIO_STREAM,
                &mut flags,
                &mut sample,
            );
            if hr < 0 {
                break;
            }
            if !sample.is_null() {
                let mut media_buf: *mut c_void = ptr::null_mut();
                if sample_convert_to_contiguous_buffer(sample, &mut media_buf) >= 0
                    && !media_buf.is_null()
                {
                    let mut raw_ptr: *mut u8 = ptr::null_mut();
                    let mut max_len = 0u32;
                    let mut cur_len = 0u32;
                    if buffer_lock(media_buf, &mut raw_ptr, &mut max_len, &mut cur_len) >= 0
                        && !raw_ptr.is_null()
                        && cur_len > 0
                    {
                        let slice = std::slice::from_raw_parts(raw_ptr, cur_len as usize);
                        if let Some(ref mut iso) = isolator {
                            if src_bits == 16 {
                                let ch = src_ch as usize;
                                let frame_bytes = ch * 2;
                                let frames = slice.len() / frame_bytes;
                                left_buf.clear();
                                right_buf.clear();
                                left_buf.reserve(frames);
                                right_buf.reserve(frames);
                                for i in 0..frames {
                                    let base = i * frame_bytes;
                                    let l = i16::from_le_bytes([slice[base], slice[base + 1]]) as f32 / 32768.0;
                                    let r = if ch >= 2 {
                                        i16::from_le_bytes([slice[base + 2], slice[base + 3]]) as f32 / 32768.0
                                    } else {
                                        l
                                    };
                                    left_buf.push(l);
                                    right_buf.push(r);
                                }
                                out_bytes.clear();
                                if src_rate == 16000 {
                                    total_out_samples += iso.process_stereo(&left_buf, &right_buf, &mut out_bytes);
                                } else {
                                    let n = left_buf.len();
                                    rs_left.clear();
                                    rs_right.clear();
                                    while (resample_pos as usize) < n {
                                        let idx = resample_pos as usize;
                                        let frac = (resample_pos - (idx as f64)) as f32;
                                        let next = (idx + 1).min(n - 1);
                                        rs_left.push(left_buf[idx] + (left_buf[next] - left_buf[idx]) * frac);
                                        rs_right.push(right_buf[idx] + (right_buf[next] - right_buf[idx]) * frac);
                                        resample_pos += ratio;
                                    }
                                    resample_pos -= n as f64;
                                    total_out_samples += iso.process_stereo(&rs_left, &rs_right, &mut out_bytes);
                                }
                                if !out_bytes.is_empty() && writer.write_all(&out_bytes).is_err() {
                                    let _ = buffer_unlock(media_buf);
                                    com_release(media_buf);
                                    com_release(sample);
                                    break;
                                }
                            }
                        } else if src_rate == 16000 && src_ch == 1 && src_bits == 16 {
                            let even_len = slice.len() & !1;
                            if writer.write_all(&slice[..even_len]).is_err() {
                                let _ = buffer_unlock(media_buf);
                                com_release(media_buf);
                                com_release(sample);
                                break;
                            }
                            total_out_samples += (even_len / 2) as u64;
                        } else if src_bits == 16 {
                            let ch = src_ch as usize;
                            let frame_bytes = ch * 2;
                            let frames = slice.len() / frame_bytes;
                            mono_buf.clear();
                            mono_buf.reserve(frames);
                            for i in 0..frames {
                                let base = i * frame_bytes;
                                let mut acc: i32 = 0;
                                for c in 0..ch {
                                    let off = base + c * 2;
                                    let v = i16::from_le_bytes([slice[off], slice[off + 1]]);
                                    acc += v as i32;
                                }
                                mono_buf.push((acc / (ch as i32)) as i16);
                            }

                            out_bytes.clear();
                            if src_rate == 16000 {
                                for &s in &mono_buf {
                                    out_bytes.extend_from_slice(&s.to_le_bytes());
                                }
                                total_out_samples += mono_buf.len() as u64;
                            } else {
                                let n = mono_buf.len();
                                while (resample_pos as usize) < n {
                                    let idx = resample_pos as usize;
                                    let frac = resample_pos - (idx as f64);
                                    let s0 = mono_buf[idx] as f64;
                                    let s1 = mono_buf[(idx + 1).min(n - 1)] as f64;
                                    let interp = (s0 + (s1 - s0) * frac)
                                        .round()
                                        .clamp(-32768.0, 32767.0) as i16;
                                    out_bytes.extend_from_slice(&interp.to_le_bytes());
                                    total_out_samples += 1;
                                    resample_pos += ratio;
                                }
                                resample_pos -= n as f64;
                            }
                            let _ = writer.write_all(&out_bytes);
                        }
                        let _ = buffer_unlock(media_buf);
                    }
                    com_release(media_buf);
                }
                com_release(sample);
            }
            if (flags & MF_SOURCE_READERF_ENDOFSTREAM) != 0 {
                break;
            }
        }

        if let Some(ref mut iso) = isolator {
            out_bytes.clear();
            total_out_samples += iso.flush(&mut out_bytes);
            if !out_bytes.is_empty() {
                let _ = writer.write_all(&out_bytes);
            }
        }

        let _ = writer.flush();
        com_release(reader);
        mf_shutdown();
        if co_initialized {
            co_uninit();
        }

        if total_out_samples == 0 {
            return 10;
        }
        0
    }
}
