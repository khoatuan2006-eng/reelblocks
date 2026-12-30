"""Local SigLIP 2 B/16-224. One tower per process, line protocol of core.Worker."""
import base64
import json
import os
import sys

import numpy as np
import onnxruntime as ort
from PIL import Image
from tokenizers import Tokenizer

folder, tower = sys.argv[1:3]
options = ort.SessionOptions()
options.intra_op_num_threads = 2
options.add_session_config_entry("session.intra_op.allow_spinning", "0")
session = ort.InferenceSession(os.path.join(folder, tower + "_model_int8.onnx"), options, providers=["CPUExecutionProvider"])
if tower == "text":
    tokenizer = Tokenizer.from_file(os.path.join(folder, "tokenizer.json")).compile()


def tokens(text):
    ids = [n for n in tokenizer.encode(text.lower()).ids if n != 0]
    if ids[:1] == [2]:
        ids = ids[1:]
    # Preserve EOS even when truncating long queries. SigLIP 2 pads to 64 with zeroes.
    ids = ids[:63] if ids[-1:] != [1] else ids[:-1][:63]
    return ids + [1] + [0] * (63 - len(ids))


def pixels(crop):
    with Image.open(crop["path"]) as image:
        tile = image.crop(tuple(crop["at"])).convert("RGB")
    return np.asarray(tile.resize((224, 224), Image.Resampling.BILINEAR), np.float32).transpose(2, 0, 1) / 127.5 - 1


for line in sys.stdin.buffer:
    job = json.loads(line)
    try:
        batch = (np.asarray([tokens(t) for t in job["texts"]], dtype=np.int64) if tower == "text"
                 else np.stack([pixels(c) for c in job["crops"]]))
        pooled = session.run(["pooler_output"], {session.get_inputs()[0].name: batch})[0]
        norms = np.linalg.norm(pooled, axis=1, keepdims=True)
        if not (np.isfinite(norms) & (norms > 0)).all():
            raise ValueError("invalid embedding")
        vectors = (pooled / norms).astype("<f4")
        reply = {"size": vectors.shape[1], "vectors": base64.b64encode(vectors.tobytes()).decode()}
    except Exception as error:
        reply = {"error": str(error)}
    print(json.dumps({"id": job["id"], **reply}), flush=True)
