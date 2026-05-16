class PinkNoiseProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    // Support up to 2 channels for stereo uncorrelated noise
    this.b0 = [0, 0]; this.b1 = [0, 0]; this.b2 = [0, 0]; this.b3 = [0, 0];
    this.b4 = [0, 0]; this.b5 = [0, 0]; this.b6 = [0, 0];
  }

  process(inputs, outputs, parameters) {
    const output = outputs[0];
    for (let c = 0; c < output.length; c++) {
      const channel = output[c];
      for (let i = 0; i < channel.length; i++) {
        const white = Math.random() * 2 - 1;
        this.b0[c] = 0.99886 * this.b0[c] + white * 0.0555179;
        this.b1[c] = 0.99332 * this.b1[c] + white * 0.0750759;
        this.b2[c] = 0.96900 * this.b2[c] + white * 0.1538520;
        this.b3[c] = 0.86650 * this.b3[c] + white * 0.3104856;
        this.b4[c] = 0.55000 * this.b4[c] + white * 0.5329522;
        this.b5[c] = -0.7616 * this.b5[c] - white * 0.0168980;
        channel[i] = (this.b0[c] + this.b1[c] + this.b2[c] + this.b3[c] + this.b4[c] + this.b5[c] + this.b6[c] + white * 0.5362) * 0.11;
        this.b6[c] = white * 0.115926;
      }
    }
    return true;
  }
}

class BrownNoiseProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    // Support up to 2 channels
    this.lastOut = [0, 0];
  }

  process(inputs, outputs, parameters) {
    const output = outputs[0];
    for (let c = 0; c < output.length; c++) {
      const channel = output[c];
      for (let i = 0; i < channel.length; i++) {
        const white = Math.random() * 2 - 1;
        this.lastOut[c] = (this.lastOut[c] + 0.02 * white) / 1.02;
        channel[i] = this.lastOut[c] * 3.5;
      }
    }
    return true;
  }
}

registerProcessor('pink-noise', PinkNoiseProcessor);
registerProcessor('brown-noise', BrownNoiseProcessor);
