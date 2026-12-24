/* APEXLINE — surface and light effects: grain, normal maps, wet/dry map, puddles, ripples, caustics,
   planar reflections, soft shadows, ambient occlusion, edge light and glowing lamps. Load before world.js and car.js. */
(function (root) {
  'use strict';
  const T3 = root.THREE, AX = root.AX = root.AX || {};
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const RIPN = 14;

  // shared by every surface shader; the game updates the values each frame
  const V4 = () => new T3.Vector4(0, 0, -99, 0);
  const U = {
    uWet: { value: 0 }, uTime: { value: 0 }, uRain: { value: 0 }, uPud: { value: 0 }, uLightK: { value: 1 }, uSunDirW: { value: new T3.Vector3(0, 1, 0) },
    uDryMap: { value: null }, uRefl: { value: null }, uReflMat: { value: new T3.Matrix4() }, uReflOn: { value: 0 }, uReflY: { value: 0 }, uExpo: { value: 0.9 },
    uRip: { value: Array.from({ length: RIPN }, V4) }, uDetail: { value: 1 }
  };
  const FX = AX.FX = { U, level: 'high', ao: true, refl: true, load: 0 };

  // ================================================================== three.js shader patches (before anything compiles)
  // soft shadows: sharp where an object touches the ground, softer the further away the thing that casts them is
  const SOFT = `
      float fxT = 1.0 / shadowMapSize.x, fxPhi = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2831853;
      float fxB = 0.0, fxC = 0.0;
      for ( int i = 0; i < 6; i ++ ) { float r = sqrt( ( float( i ) + 0.5 ) / 6.0 ) * 9.0, a = float( i ) * 2.3999632 + fxPhi;
        float z = unpackRGBAToDepth( texture2D( shadowMap, shadowCoord.xy + vec2( cos( a ), sin( a ) ) * r * fxT ) ); if ( z < shadowCoord.z - 0.0009 ) { fxB += z; fxC += 1.0; } }
      {
        float w = fxC > 0.0 ? clamp( ( shadowCoord.z - fxB / fxC ) * 300.0, 1.2, 9.0 ) : 1.2, s = 0.0, zc = shadowCoord.z - ( w - 1.2 ) * 0.00009;
        float fxM = fxC > 0.0 ? 9.0 : 4.0; // open ground needs only a few samples
        for ( int i = 0; i < 9; i ++ ) { if ( float( i ) >= fxM ) break; float r = sqrt( ( float( i ) + 0.5 ) / fxM ) * w, a = float( i ) * 2.3999632 + fxPhi; s += texture2DCompare( shadowMap, shadowCoord.xy + vec2( cos( a ), sin( a ) ) * r * fxT, zc ); }
        vec2 fxE = smoothstep( vec2( 0.5 ), vec2( 0.42 ), abs( shadowCoord.xy - 0.5 ) );
        shadow = mix( 1.0, s / fxM, fxE.x * fxE.y );
      }
`;
  const CH = T3.ShaderChunk; FX.patched = [];
  if (CH && typeof CH.shadowmap_pars_fragment === 'string') {
    const k = '#if defined( SHADOWMAP_TYPE_PCF )';
    if (CH.shadowmap_pars_fragment.indexOf(k) >= 0) { CH.shadowmap_pars_fragment = CH.shadowmap_pars_fragment.replace(k, '#if defined( SHADOWMAP_TYPE_PCF_SOFT )' + SOFT + '\t\t#elif defined( SHADOWMAP_TYPE_PCF )'); FX.patched.push('shadow'); }
  }
  // fresnel rim: edges that turn away from the camera pick up light from the sky (not on flat ground, see FX_NORIM)
  if (CH && typeof CH.lights_fragment_end === 'string') {
    CH.lights_fragment_end += `
#if ( NUM_HEMI_LIGHTS > 0 ) && ! defined( FX_NORIM )
  { float fxR = 1.0 - saturate( dot( geometry.normal, geometry.viewDir ) ); fxR = fxR * fxR; fxR *= fxR;
    reflectedLight.indirectSpecular += fxR * 0.30 * hemisphereLights[ 0 ].skyColor * ( 0.35 + 0.65 * saturate( dot( geometry.normal, ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) * 0.5 + 0.5 ) ); }
#endif
`; FX.patched.push('rim');
  }

  // ================================================================== tileable detail maps: RG = normal, B = height, A = grain
  const h2 = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967295; };
  function pn(u, v, per, s) { // value noise that repeats every `per` cells; u, v in 0..1
    const x = u * per, y = v * per, ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const m = q => ((q % per) + per) % per, a = h2(m(ix), m(iy), s), b = h2(m(ix + 1), m(iy), s), c = h2(m(ix), m(iy + 1), s), d = h2(m(ix + 1), m(iy + 1), s);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  const HEIGHT = { // height 0..1 and slope strength for each surface; the tile size in metres is in KIND
    asphalt: (u, v) => { const g = pn(u, v, 96, 1), g2 = pn(u, v, 41, 2), l = pn(u, v, 6, 3); return 0.52 * g * g + 0.3 * g2 + 0.18 * l; },
    sand: (u, v) => { const w = pn(u, v, 4, 5) * 1.3 + pn(u, v, 9, 6) * 0.5; return 0.55 * (0.5 + 0.5 * Math.sin((v * 12 + w) * 6.28318)) + 0.25 * pn(u, v, 24, 7) + 0.2 * pn(u, v, 110, 8); },
    grass: (u, v) => 0.45 * pn(u, v, 120, 9) + 0.35 * pn(u, v * 0.5 + 0.0, 58, 10) + 0.2 * pn(u, v, 10, 11),
    concrete: (u, v) => { const p = pn(u, v, 60, 12), pit = p > 0.86 ? (p - 0.86) * 4 : 0, j = Math.min(v % 0.5, 0.5 - (v % 0.5)); return 0.55 + 0.25 * pn(u, v, 12, 13) + 0.12 * pn(u, v, 110, 14) - pit - (j < 0.006 ? 0.35 : 0); },
    brick: (u, v) => { const r = Math.floor(v * 12), x = u * 6 + (r % 2 ? 0.5 : 0), c = Math.floor(x) % 6, fx = x - Math.floor(x), fy = v * 12 - r, e = Math.min(fx * 2, (1 - fx) * 2, fy, 1 - fy); return clamp(e / 0.13, 0, 1) * (0.72 + 0.2 * h2(c, r, 15)) + 0.12 * pn(u, v, 90, 16); }
  };
  const KIND = { asphalt: { tile: 1.5, n: 0.42, n2: 0.05, grain: 0.3, slope: 4 }, sand: { tile: 5, n: 0.7, grain: 0.13, slope: 9 }, grass: { tile: 3.2, n: 0.8, grain: 0.34, slope: 6 }, concrete: { tile: 3, n: 0.6, grain: 0.18, slope: 4 }, brick: { tile: 1.8, n: 1, grain: 0.34, slope: 5 } };
  const maps = {};
  function pack(n, hgt, slope, alb) {
    const d = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, l = hgt[y * n + (x + n - 1) % n], r = hgt[y * n + (x + 1) % n], b = hgt[((y + n - 1) % n) * n + x], t = hgt[((y + 1) % n) * n + x], dx = (l - r) * slope, dy = (b - t) * slope, m = 1 / Math.hypot(dx, dy, 1);
      d[i * 4] = 127.5 + 127.5 * dx * m; d[i * 4 + 1] = 127.5 + 127.5 * dy * m; d[i * 4 + 2] = clamp(hgt[i], 0, 1) * 255; d[i * 4 + 3] = clamp(alb(x / n, y / n, hgt[i]), 0, 1) * 255;
    }
    const tx = new T3.DataTexture(d, n, n, T3.RGBAFormat); tx.wrapS = tx.wrapT = T3.RepeatWrapping; tx.magFilter = T3.LinearFilter; tx.minFilter = T3.LinearMipmapLinearFilter; tx.generateMipmaps = true; tx.anisotropy = 8; tx.needsUpdate = true; return tx;
  }
  function detailMap(kind) {
    if (maps[kind]) return maps[kind];
    const n = 256, f = HEIGHT[kind], hgt = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) hgt[y * n + x] = f(x / n, y / n);
    return maps[kind] = pack(n, hgt, KIND[kind].slope, (u, v, h) => 0.5 + (h - 0.5) * 0.7 + (h2(Math.floor(u * n), Math.floor(v * n), 77) - 0.5) * 0.45);
  }
  // relief taken from a painted texture (spectators, kerbs, boards): brighter paint stands out
  function reliefOf(tex, key, slope) {
    if (maps[key]) return maps[key];
    const cv = tex && tex.image, n = 256; let hgt = new Float32Array(n * n).fill(0.5);
    try { const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); g.drawImage(cv, 0, 0, n, n); const d = g.getImageData(0, 0, n, n).data; if (d && d.length >= n * n * 4) for (let i = 0; i < n * n; i++) hgt[(n - 1 - Math.floor(i / n)) * n + i % n] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255; } catch (e) { }
    return maps[key] = pack(n, hgt, slope, (u, v) => 0.5 + (h2(Math.floor(u * n), Math.floor(v * n), 78) - 0.5) * 0.5);
  }

  // ================================================================== the surface shader
  // o.kind: detail map; o.relief: [texture, key, slope] uses the mesh's own uv instead; o.ground: flat ground (no rim light);
  // o.track: geometry carries aTrk (across, along) so the drying line, grooves, reflections and ripples work
  FX.surf = function (mat, tag, o) {
    o = o || {}; const K = KIND[o.kind] || KIND.concrete, f = x => (+x).toFixed(3), wetty = o.puddle !== undefined || o.dark !== undefined, trk = !!o.track, pud = o.puddle == null ? 1 : o.puddle;
    const map = o.relief ? reliefOf(o.relief[0], o.relief[1], o.relief[2]) : detailMap(o.kind || 'concrete'), low = FX.level === 'low';
    const nK = o.n != null ? o.n : K.n, gK = o.grain != null ? o.grain : K.grain;
    mat.onBeforeCompile = sh => {
      for (const k in U) sh.uniforms[k] = U[k]; sh.uniforms.uDet = { value: map };
      const D = (o.ground ? '#define FX_NORIM\n' : '') + (trk ? '#define FX_TRK\n' : '') + (wetty && pud > 0.01 ? '#define FX_PUD\n' : '') + (low ? '#define FX_LOW\n' : '');
      sh.vertexShader = '#define FX_SURF\n' + D + sh.vertexShader.replace('#include <common>', `#include <common>
        varying vec3 vWP; varying vec3 vWN;
        #ifdef FX_TRK
          attribute vec2 aTrk; varying vec2 vTrk;
        #endif`).replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 q = vec4( transformed, 1.0 ); vec3 qn = objectNormal;
          #ifdef USE_INSTANCING
            q = instanceMatrix * q; qn = mat3( instanceMatrix ) * qn;
          #endif
          vWP = ( modelMatrix * q ).xyz; vWN = mat3( modelMatrix ) * qn; }
        #ifdef FX_TRK
          vTrk = aTrk;
        #endif`);
      sh.fragmentShader = D + sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vWP; varying vec3 vWN; uniform float uWet, uTime, uRain, uPud, uLightK, uReflOn, uReflY, uExpo, uDetail; uniform sampler2D uDet, uDryMap, uRefl; uniform mat4 uReflMat; uniform vec4 uRip[ ${RIPN} ]; uniform vec3 uSunDirW;
        #ifdef FX_TRK
          varying vec2 vTrk;
        #endif
        float h21( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
        float vn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f ); return mix( mix( h21( i ), h21( i + vec2( 1, 0 ) ), f.x ), mix( h21( i + vec2( 0, 1 ) ), h21( i + vec2( 1, 1 ) ), f.x ), f.y ); }
        float fb( vec2 p ) { return .5 * vn( p ) + .25 * vn( p * 2.1 + 3. ) + .125 * vn( p * 4.3 + 7. ) + .0625 * vn( p * 8.7 + 1. ); }
        // rain rings: one drop per cell, each with its own clock
        vec2 rings( vec2 p, float t ) { vec2 i = floor( p ), f = fract( p ) - .5; float r = h21( i ), k = fract( t * ( .7 + r * .6 ) + r * 7. ); vec2 c = ( vec2( h21( i + 5.1 ), h21( i + 9.7 ) ) - .5 ) * .5; vec2 d = f - c; float l = length( d ) + 1e-4;
          return d / l * sin( ( l - k * .42 ) * 46. ) * smoothstep( .07, .0, abs( l - k * .42 ) ) * ( 1. - k ); }
        float web( vec2 p ) { return 1. - abs( vn( p ) * 2. - 1. ); }
        // light focused by a moving water surface: bright threads that wander and merge
        float caustic( vec2 p, float t ) { vec2 q = p + vec2( vn( p * .9 + t * .6 ), vn( p * .9 - t * .5 + 7. ) ) * .9; float a = web( q * 1.7 + t * .35 ) * web( q * 2.3 - t * .42 + 3. ); return pow( a, 5. ) * 2.6; }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 fxTx, fxTy; vec2 fxUv; vec3 fxN = normalize( vWN );
        ${o.relief ? `{ vec3 p1 = dFdx( vWP ), p2 = dFdy( vWP ); vec2 u1 = dFdx( vUv ), u2 = dFdy( vUv ); fxTx = p1 * u2.y - p2 * u1.y; fxTy = p2 * u1.x - p1 * u2.x; float dd = u1.x * u2.y - u2.x * u1.y; dd = dd < 0. ? -1. : 1.; fxTx = normalize( fxTx * dd + 1e-9 ); fxTy = normalize( fxTy * dd + 1e-9 ); fxUv = vUv; }` :
          `if ( abs( fxN.y ) > .62 ) { fxTx = vec3( 1., 0., 0. ); fxTy = vec3( 0., 0., 1. ); fxUv = vWP.xz / ${f(K.tile)}; } else { fxTx = normalize( vec3( fxN.z, 0., - fxN.x ) ); fxTy = vec3( 0., 1., 0. ); fxUv = vec2( dot( vWP, fxTx ), vWP.y ) / ${f(K.tile)}; }`}
        vec4 fxD = texture2D( uDet, fxUv ); vec2 fxNxy = ( fxD.rg * 2. - 1. ) * ${f(nK)} * uDetail;
        #ifndef FX_LOW
          ${o.relief ? '' : 'vec4 fxD2 = texture2D( uDet, fxUv * .137 + .31 ); diffuseColor.rgb *= 1. + ( fxD2.a - .5 ) * ' + f(gK * 1.1) + '; fxNxy += ( fxD2.rg * 2. - 1. ) * ' + f(nK * (K.n2 || 0.35)) + ';'}
          { vec2 gp = vWP.xz * 70. + vWP.y * 53.; float gf = 1. - smoothstep( .25, 1.2, max( fwidth( gp.x ), fwidth( gp.y ) ) ); diffuseColor.rgb *= 1. + ( h21( floor( gp ) ) - .5 ) * ${f(gK * 0.8)} * gf; } // procedural grain, close up only
        #endif
        diffuseColor.rgb *= 1. + ( fxD.a - .5 ) * ${f(gK * 1.7)};
        float fxWet = uWet, fxDry = 0., fxPuddle = 0., fxCau = 0.; vec2 fxWave = vec2( 0. );
        #ifdef FX_TRK
          fxDry = texture2D( uDryMap, vTrk ).r; fxWet *= 1. - .86 * fxDry;
          #ifndef FX_LOW
            { float la = vTrk.x * 23., fw = fwidth( la ) * 18.; vec3 q1 = dFdx( vWP ), q2 = dFdy( vWP ); vec3 lt = q1 * dFdy( vTrk.y ) - q2 * dFdx( vTrk.y ); float gg = cos( la * 113. + vn( vWP.xz * .4 ) * 2. ) * ( 1. - smoothstep( .05, .35, fw ) ) * .16; if ( dot( lt, lt ) > 1e-16 ) { lt = normalize( lt ); fxNxy += vec2( dot( lt, fxTx ), dot( lt, fxTy ) ) * gg; } } // fine grooves along the road
          #endif
        #endif
        ${wetty ? `float fxWk = smoothstep( .04, .5, fxWet );
        #ifdef FX_PUD
          { float lv = uPud * ( 1. - .9 * fxDry ), nz = fb( vWP.xz * .045 ) + ( vn( vWP.xz * .6 ) - .5 ) * .06 + ( .5 - fxD.b ) * .07;
            fxPuddle = smoothstep( .60 - lv * .20, .665 - lv * .17, nz ) * ${f(pud)} * fxWk * smoothstep( .02, .2, lv ); }
          #ifndef FX_LOW
          if ( fxPuddle > .02 || fxWk > .3 ) {
            float film = max( fxPuddle, fxWk * .25 );
            if ( uRain > .02 ) fxWave += ( rings( vWP.xz * 1.6, uTime ) + rings( vWP.xz * 2.7 + 3.3, uTime * 1.2 ) * .7 ) * uRain * film;
            float ag = 0.;
            for ( int i = 0; i < ${RIPN}; i ++ ) { vec4 r = uRip[ i ]; float a = uTime - r.z; if ( a < 0. || a > 2.6 ) continue; vec2 d = vWP.xz - r.xy; float l = length( d ) + 1e-3, fr = a * 3.4 + .25; float e = exp( - a * 1.5 ) * r.w;
              fxWave += d / l * cos( ( l - fr ) * 8. ) * exp( - pow( ( l - fr ) * 1.3, 2. ) ) * e * film; ag += exp( - l * l / ( 1.5 + fr * fr * 1.4 ) ) * e; }
            fxCau = ( fxPuddle * ( .10 + min( ag, 1.4 ) ) + fxWk * .22 * min( ag, 1. ) ) * caustic( vWP.xz * 1.15, uTime );
          }
          #endif
        #endif
        diffuseColor.rgb *= mix( 1., ${f(o.dark == null ? 0.5 : o.dark)}, smoothstep( 0., .6, fxWet ) ) * ( 1. - .3 * fxPuddle );
        fxNxy *= ( 1. - .55 * fxWk ) * ( 1. - .96 * fxPuddle );` : ''}`)
        .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = roughness;
        #ifdef USE_ROUGHNESSMAP
          roughnessFactor *= texture2D( roughnessMap, vUv ).g;
        #endif
        roughnessFactor = clamp( roughnessFactor + ( fxD.b - .5 ) * .16, .03, 1. );
        ${wetty ? `roughnessFactor = mix( roughnessFactor, mix( ${f(o.wetRough == null ? 0.34 : o.wetRough)}, .035, fxPuddle ), fxWk );` : ''}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize( normal + ( viewMatrix * vec4( fxTx * ( fxNxy.x + fxWave.x * .30 ) + fxTy * ( fxNxy.y + fxWave.y * .30 ), 0. ) ).xyz );`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if defined( FX_PUD ) && ! defined( FX_LOW )
          totalEmissiveRadiance += vec3( .80, .95, 1. ) * fxCau * .25 * uLightK;
          if ( uReflOn > .01 && fxWk > .05 ) {
            vec4 rc = uReflMat * vec4( vWP, 1. ); vec3 V = normalize( cameraPosition - vWP ); float fr = .035 + .965 * pow( 1. - saturate( V.y ), 5. );
            float k = ( fxPuddle + fxWk * .16 * ( 1. - fxPuddle ) ) * uReflOn * ( 1. - smoothstep( .8, 3.5, abs( vWP.y - uReflY ) ) );
            if ( k > .01 && rc.w > 0. ) { vec2 ru = rc.xy / rc.w + fxWave * .035 + fxNxy * .02 * ( 1. - fxPuddle );
              vec3 rr = texture2D( uRefl, ru ).rgb; if ( fxPuddle < .5 ) rr = ( rr + texture2D( uRefl, ru + vec2( 0., .012 ) ).rgb + texture2D( uRefl, ru - vec2( .004, .02 ) ).rgb ) / 3.;
              rr = pow( rr, vec3( 2.2 ) ); rr = min( rr / max( vec3( 1.06 ) - rr, vec3( .06 ) ), vec3( 6. ) ) * .72 / uExpo;
              float e = clamp( k * ( .28 + fr ), 0., .94 ); reflectedLight.indirectSpecular = mix( reflectedLight.indirectSpecular, rr, e ); reflectedLight.directDiffuse *= 1. - e * .75; reflectedLight.indirectDiffuse *= 1. - e * .75; }
          }
        #endif`);
    };
    mat.customProgramCacheKey = () => 'fx7|' + tag + '|' + (o.kind || '') + '|' + (o.relief ? o.relief[1] : '') + '|' + FX.level;
    return mat;
  };

  // lamps: a bright core seen through the shell, warm light leaking out at the edges, and daylight passing through when they are off
  FX.lamp = function (mat, tag) {
    mat.onBeforeCompile = sh => {
      sh.uniforms.uSunDirW = U.uSunDirW; sh.uniforms.uLightK = U.uLightK;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSunDirW; uniform float uLightK;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 V = normalize( vViewPosition ); float nv = saturate( dot( normal, V ) ), rim = ( 1. - nv ) * ( 1. - nv );
          vec3 L = ( viewMatrix * vec4( uSunDirW, 0. ) ).xyz; float back = pow( saturate( dot( V, - normalize( L + normal * .35 ) ) ), 3. ), wrap = saturate( ( dot( normal, L ) + .6 ) / 1.6 );
          totalEmissiveRadiance = totalEmissiveRadiance * ( .45 + 1.1 * pow( nv, 1.6 ) ) + totalEmissiveRadiance * vec3( 1., .58, .32 ) * rim * .8;
          totalEmissiveRadiance += ( diffuseColor.rgb * .5 + vec3( .06, .05, .04 ) ) * ( back * .9 + wrap * .10 ) * uLightK; }`);
    };
    mat.customProgramCacheKey = () => 'fxlamp' + (tag || ''); return mat;
  };

  // soft round sprite used for lamp halos, light pools and the dark patch under trees
  let dot = null;
  FX.dotTex = function () { if (dot) return dot; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 2, 64, 64, 63); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.42)'); r.addColorStop(0.7, 'rgba(255,255,255,.09)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return dot = new T3.CanvasTexture(c); };

  // ================================================================== wet/dry map of the circuit: every car clears and dries the strip its tyres run on
  const MW = 64; let MH = 1024, dry = null, dryB = null, dryTex = null, trk = null, scan = 0, upT = 0; const lastRow = new Map();
  FX.edge = T => T.halfW + 3;
  FX.initTrack = function (T) {
    trk = T; dry = new Float32Array(MW * MH); dryB = new Uint8Array(MW * MH); if (dryTex) dryTex.dispose(); lastRow.clear();
    dryTex = new T3.DataTexture(dryB, MW, MH, T3.LuminanceFormat); dryTex.wrapT = T3.RepeatWrapping; dryTex.wrapS = T3.ClampToEdgeWrapping; dryTex.magFilter = dryTex.minFilter = T3.LinearFilter; dryTex.generateMipmaps = false; dryTex.needsUpdate = true; U.uDryMap.value = dryTex;
  };
  FX.resetDry = function (wetNow) { if (dry) { dry.fill(0); dryB.fill(0); dryTex.needsUpdate = true; } lastRow.clear(); U.uPud.value = wetNow > 0.25 ? 0.55 * wetNow : 0; for (const v of U.uRip.value) v.set(0, 0, -99, 0); };
  // s: distance along the lap, d: offset from the centre line (left +)
  FX.drive = function (id, s, d, speed) {
    if (!dry || U.uWet.value < 0.04) { lastRow.delete(id); return; }
    const row = s / trk.L * MH, prev = lastRow.get(id); lastRow.set(id, row); if (prev == null) return;
    let dr = row - prev; if (dr < -MH / 2) dr += MH; if (dr <= 0 || dr > 12) return;
    const E = FX.edge(trk), amt = 0.045 * dr * clamp(speed / 30, 0.25, 1), n = Math.ceil(dr), r0 = Math.floor(prev);
    for (const w of [-0.82, 0.82]) { const c = (d + w + E) / (2 * E) * MW - 0.5, ci = Math.round(c);
      for (let k = 0; k <= n; k++) { const r = (((r0 + k) % MH) + MH) % MH; for (let q = -2; q <= 2; q++) { const x = ci + q; if (x < 0 || x >= MW) continue; const g = Math.exp(-((x - c) * (x - c)) * 0.55), i = r * MW + x; dry[i] += amt / (n + 1) * g * (1 - dry[i]) * 2; } } }
  };
  FX.dryAt = (s, d) => { if (!dry) return 0; const E = FX.edge(trk), x = clamp(Math.round((d + E) / (2 * E) * MW), 0, MW - 1), r = Math.floor((((s / trk.L) % 1) + 1) % 1 * MH); return dry[r * MW + x]; };
  let ripI = 0; FX.ripple = function (x, z, k) { const v = U.uRip.value[ripI = (ripI + 1) % RIPN]; v.set(x, z, U.uTime.value, k); };
  function stepWet(dt, rain) {
    U.uPud.value = clamp(U.uPud.value + dt * (rain > 0.03 ? rain * 0.011 : -0.007), 0, U.uWet.value < 0.05 ? 0 : 0.88);
    if (!dry) return;
    const chunk = MH / 16, a = scan * chunk * MW, b = a + chunk * MW, k = Math.exp(-dt * 16 * (0.002 + 0.030 * rain)); scan = (scan + 1) % 16; // heavy rain washes the dry line away again
    for (let i = a; i < b; i++) { const v = dry[i] * k; dry[i] = v; dryB[i] = v * 255; }
    upT += dt; if (upT > 0.25) { upT = 0; dryTex.needsUpdate = true; }
  }

  // ================================================================== planar reflection of the scene in standing water
  let tick = false, R = null, S = null, Cm = null, rRT = null, dRT = null, aRT = null, fsScene = null, fsCam = null, fsMesh = null, mAO = null, mBlur = null, bRT = null, mMix = null, dMat = null, W = 0, H = 0;
  const refCam = new T3.PerspectiveCamera(), n3 = new T3.Vector3(), p3 = new T3.Vector3(), v3 = new T3.Vector3(), t3 = new T3.Vector3(), plane = new T3.Plane(), clip4 = new T3.Vector4(), q4 = new T3.Vector4();
  FX.init = function (renderer, scene, camera) { R = renderer; S = scene; Cm = camera; };
  const want = k => k === 'refl' ? FX.refl && FX.level !== 'low' : FX.ao && FX.level === 'high' && FX.load < 1;
  FX.reflect = function (hide, y, gx, gz) { // gx, gz: slope of the road under the car
    const wet = U.uWet.value, on = want('refl') && wet > 0.1 && U.uPud.value > 0.02; U.uReflOn.value = on ? 1 : 0; if (!on) return false;
    if (rRT && (tick = !tick)) return false; // every other frame: the image is pinned to the ground by its own matrix, so it does not swim
    const k = FX.level === 'high' && FX.load < 2 ? 0.45 : 0.3, sz = R.getDrawingBufferSize(new T3.Vector2()), w = Math.max(64, Math.round(sz.x * k)), h = Math.max(64, Math.round(sz.y * k));
    if (!rRT) { rRT = new T3.WebGLRenderTarget(w, h, { minFilter: T3.LinearFilter, magFilter: T3.LinearFilter, format: T3.RGBFormat }); rRT.texture.encoding = R.outputEncoding; } else if (rRT.width !== w || rRT.height !== h) rRT.setSize(w, h);
    n3.set(-gx, 1, -gz).normalize(); p3.set(FX.cx || 0, y, FX.cz || 0);
    const cw = v3.setFromMatrixPosition(Cm.matrixWorld), dist = t3.copy(cw).sub(p3).dot(n3); if (dist < 0.05) { U.uReflOn.value = 0; return false; }
    // mirror the camera in the plane
    refCam.position.copy(cw).addScaledVector(n3, -2 * dist);
    const rot = new T3.Matrix4().extractRotation(Cm.matrixWorld), look = new T3.Vector3(0, 0, -1).applyMatrix4(rot), up = new T3.Vector3(0, 1, 0).applyMatrix4(rot);
    look.reflect(n3); up.reflect(n3); refCam.up.copy(up); refCam.lookAt(look.add(refCam.position)); refCam.near = Cm.near; refCam.far = Cm.far; refCam.updateMatrixWorld(); refCam.projectionMatrix.copy(Cm.projectionMatrix);
    U.uReflMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(refCam.projectionMatrix).multiply(refCam.matrixWorldInverse); U.uReflY.value = y;
    // oblique near plane: nothing below the water ends up in the mirror image
    plane.setFromNormalAndCoplanarPoint(n3, p3.addScaledVector(n3, -0.02)).applyMatrix4(refCam.matrixWorldInverse); clip4.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const P = refCam.projectionMatrix, e = P.elements; q4.set((Math.sign(clip4.x) + e[8]) / e[0], (Math.sign(clip4.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); clip4.multiplyScalar(2 / clip4.dot(q4)); e[2] = clip4.x; e[6] = clip4.y; e[10] = clip4.z + 1; e[14] = clip4.w;
    const was = hide.filter(o => o && o.visible); was.forEach(o => { o.visible = false; });
    U.uReflOn.value = 0; R.setRenderTarget(rRT); R.clear(); R.render(S, refCam); R.setRenderTarget(null); was.forEach(o => { o.visible = true; });
    U.uRefl.value = rRT.texture; U.uReflOn.value = 1; return true;
  };

  // ================================================================== ambient occlusion and edge light, from a depth-only pass
  const VS = 'varying vec2 vU; void main() { vU = uv; gl_Position = vec4( position.xy, 0., 1. ); }';
  const DEPTH = 'varying vec2 vU; uniform sampler2D tD; uniform vec2 uNF; float lin( vec2 u ) { float z = texture2D( tD, u ).x; return uNF.x * uNF.y / ( uNF.y - z * ( uNF.y - uNF.x ) ); }';
  function initAO() {
    fsScene = new T3.Scene(); fsCam = new T3.OrthographicCamera(-1, 1, 1, -1, 0, 1); fsMesh = new T3.Mesh(new T3.PlaneGeometry(2, 2)); fsMesh.frustumCulled = false; fsScene.add(fsMesh);
    dMat = new T3.ShaderMaterial({ colorWrite: false, vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n#include <project_vertex>\n}', fragmentShader: 'void main() { gl_FragColor = vec4( 1. ); }' }); // own shader: a built-in one trips over scenery with and without per-copy colours
    mAO = new T3.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tD: { value: null }, uNF: { value: new T3.Vector2() }, uTan: { value: new T3.Vector2() }, uPx: { value: new T3.Vector2() } }, vertexShader: VS, fragmentShader: DEPTH + `
      uniform vec2 uTan, uPx; vec3 pos( vec2 u ) { float z = lin( u ); return vec3( ( u * 2. - 1. ) * uTan * z, - z ); }
      void main() { vec3 P = pos( vU ); float z = - P.z; if ( z > 170. ) { gl_FragColor = vec4( 1. ); return; }
        vec3 r = pos( vU + vec2( uPx.x, 0. ) ) - P, l = P - pos( vU - vec2( uPx.x, 0. ) ), t = pos( vU + vec2( 0., uPx.y ) ) - P, b = P - pos( vU - vec2( 0., uPx.y ) );
        vec3 N = normalize( cross( abs( r.z ) < abs( l.z ) ? r : l, abs( t.z ) < abs( b.z ) ? t : b ) );
        float phi = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) ) * 6.2831853, rad = mix( .55, 1.7, smoothstep( 4., 40., z ) ); vec2 sr = min( rad / ( uTan * z ) * .5, vec2( .16 ) ); float o = 0.;
        for ( int i = 0; i < 10; i ++ ) { float f = ( float( i ) + .5 ) / 10., a = float( i ) * 2.3999632 + phi; vec3 d = pos( vU + vec2( cos( a ), sin( a ) ) * sr * sqrt( f ) ) - P; float q = length( d ) + 1e-4; o += max( dot( d, N ) / q - .10 - .0012 * z, 0. ) * smoothstep( rad * 1.6, rad * .3, q ); }
        gl_FragColor = vec4( clamp( 1. - o / 10. * 2.5, 0., 1. ) ); }` });
    mBlur = new T3.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tD: { value: null }, tA: { value: null }, uNF: mAO.uniforms.uNF, uPx: { value: new T3.Vector2() } }, vertexShader: VS, fragmentShader: DEPTH + `
      uniform sampler2D tA; uniform vec2 uPx; void main() { float z = lin( vU ), s = 0., w = 0.;
        for ( int x = -1; x <= 2; x ++ ) for ( int y = -1; y <= 2; y ++ ) { vec2 u = vU + ( vec2( x, y ) - .5 ) * uPx; float g = exp( - abs( lin( u ) - z ) / ( z * .02 + .04 ) ) + 1e-4; s += texture2D( tA, u ).r * g; w += g; }
        gl_FragColor = vec4( s / w ); }` });
    mMix = new T3.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: T3.CustomBlending, blendEquation: T3.AddEquation, blendSrc: T3.DstColorFactor, blendDst: T3.SrcColorFactor, blendSrcAlpha: T3.ZeroFactor, blendDstAlpha: T3.OneFactor,
      uniforms: { tD: { value: null }, tA: { value: null }, uNF: mAO.uniforms.uNF, uPx: { value: new T3.Vector2() }, uFog: { value: new T3.Vector2(500, 6000) }, uEdge: { value: 0.2 } }, vertexShader: VS, fragmentShader: DEPTH + `
      uniform sampler2D tA; uniform vec2 uPx, uFog; uniform float uEdge;
      void main() { float z = lin( vU );
        float clear = ( 1. - smoothstep( uFog.x, uFog.y, z ) ) * ( 1. - smoothstep( 70., 160., z ) ), ao = mix( 1., texture2D( tA, vU ).r, .85 * clear );
        float c = 1. / z, h = 2. * c - 1. / lin( vU + vec2( uPx.x, 0. ) ) - 1. / lin( vU - vec2( uPx.x, 0. ) ), v = 2. * c - 1. / lin( vU + vec2( 0., uPx.y ) ) - 1. / lin( vU - vec2( 0., uPx.y ) );
        float e = smoothstep( .014, .09, max( h, v ) * z ) * ( 1. - smoothstep( 12., 80., z ) ) * clear; // where a surface folds away from the viewer
        gl_FragColor = vec4( vec3( .5 * ao * ( 1. + e * uEdge ) + .001 ), 1. ); }` });
  }
  FX.occlude = function (hide, light) {
    if (!want('ao')) return; if (!mAO) initAO();
    const sz = R.getDrawingBufferSize(new T3.Vector2()), w = sz.x | 0, h = sz.y | 0; if (w < 8 || h < 8) return;
    if (W !== w || H !== h) {
      W = w; H = h; if (dRT) { dRT.dispose(); dRT.depthTexture.dispose(); aRT.dispose(); bRT.dispose(); }
      dRT = new T3.WebGLRenderTarget(w, h, { minFilter: T3.NearestFilter, magFilter: T3.NearestFilter }); dRT.depthTexture = new T3.DepthTexture(w, h, T3.UnsignedIntType); dRT.depthTexture.minFilter = dRT.depthTexture.magFilter = T3.NearestFilter;
      aRT = new T3.WebGLRenderTarget(Math.ceil(w / 2), Math.ceil(h / 2), { minFilter: T3.LinearFilter, magFilter: T3.LinearFilter, depthBuffer: false }); bRT = aRT.clone();
    }
    const was = hide.filter(o => o && o.visible); was.forEach(o => { o.visible = false; });
    const ac = R.autoClear, tm = R.toneMapping, bg = S.background; const f0 = Cm.far, au = S.autoUpdate; Cm.far = 180; Cm.updateProjectionMatrix(); S.autoUpdate = false; /* only what is near needs contact shading */ S.overrideMaterial = dMat; R.autoClear = true; R.setRenderTarget(dRT); R.render(S, Cm); S.overrideMaterial = null; S.autoUpdate = au; S.background = bg; was.forEach(o => { o.visible = true; });
    const th = Math.tan(Cm.fov * Math.PI / 360); mAO.uniforms.tD.value = mMix.uniforms.tD.value = dRT.depthTexture; mAO.uniforms.uNF.value.set(Cm.near, Cm.far); Cm.far = f0; Cm.updateProjectionMatrix(); mAO.uniforms.uTan.value.set(th * Cm.aspect, th); mAO.uniforms.uPx.value.set(1 / w, 1 / h); mMix.uniforms.uPx.value.set(1 / w, 1 / h); mMix.uniforms.tA.value = bRT.texture; mBlur.uniforms.tA.value = aRT.texture; mBlur.uniforms.tD.value = dRT.depthTexture; mBlur.uniforms.uPx.value.set(1 / aRT.width, 1 / aRT.height); mMix.uniforms.uEdge.value = 0.07 + 0.20 * light;
    if (S.fog) mMix.uniforms.uFog.value.set(S.fog.near * 0.6, Math.max(S.fog.near + 30, S.fog.far * 0.35));
    fsMesh.material = mAO; R.setRenderTarget(aRT); R.render(fsScene, fsCam); fsMesh.material = mBlur; R.setRenderTarget(bRT); R.render(fsScene, fsCam); R.setRenderTarget(null);
    fsMesh.material = mMix; R.autoClear = false; R.render(fsScene, fsCam); R.autoClear = ac; R.toneMapping = tm;
  };

  FX.update = function (dt, w, sky) { // w: weather
    U.uTime.value += dt; if (U.uTime.value > 3000) { U.uTime.value -= 3000; for (const v of U.uRip.value) v.z = -99; }
    U.uWet.value = w.wet; U.uRain.value = w.rain; U.uLightK.value = sky.lightMul; U.uExpo.value = sky.exposure; U.uSunDirW.value.copy(sky.sunDir); stepWet(dt, w.rain);
  };
})(typeof window !== 'undefined' ? window : globalThis);
