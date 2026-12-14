function createLogoCompositor(canvas) {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: false });
  if (!gl) return createCanvasLogoCompositor(canvas);

  function compileShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  }

  const program = gl.createProgram();
  gl.attachShader(program, compileShader(gl.VERTEX_SHADER, `
    attribute vec2 position;
    varying vec2 uv;
    void main() {
      gl_Position = vec4(position, 0.0, 1.0);
      uv = vec2((position.x + 1.0) * 0.5, (1.0 - position.y) * 0.5);
    }
  `));
  gl.attachShader(program, compileShader(gl.FRAGMENT_SHADER, `
    precision mediump float;
    uniform sampler2D frame;
    varying vec2 uv;
    void main() {
      vec2 colorUV = vec2(uv.x * 0.5, uv.y);
      vec3 color = texture2D(frame, colorUV).rgb;
      float mask = texture2D(frame, colorUV + vec2(0.5, 0.0)).r;
      gl_FragColor = vec4(color, clamp((mask - 0.02) / 0.96, 0.0, 1.0));
    }
  `));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  const vertices = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.viewport(0, 0, canvas.width, canvas.height);

  return video => {
    if (gl.isContextLost()) return false;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  };
}

function createCanvasLogoCompositor(canvas) {
  const { width, height } = canvas;
  const packedFrame = document.createElement('canvas');
  packedFrame.width = width * 2;
  packedFrame.height = height;
  const source = packedFrame.getContext('2d', { willReadFrequently: true });
  const output = canvas.getContext('2d');
  if (!source || !output) return null;
  const frame = output.createImageData(width, height);

  return video => {
    source.drawImage(video, 0, 0, packedFrame.width, height);
    const pixels = source.getImageData(0, 0, packedFrame.width, height).data;
    const rowBytes = width * 4;
    for (let row = 0; row < height; row++) {
      const start = row * rowBytes;
      for (let index = start; index < start + rowBytes; index += 4) {
        const color = index + start;
        frame.data[index] = pixels[color];
        frame.data[index + 1] = pixels[color + 1];
        frame.data[index + 2] = pixels[color + 2];
        frame.data[index + 3] = (pixels[color + rowBytes] - 5) / 0.96;
      }
    }
    output.putImageData(frame, 0, 0);
    return true;
  };
}
