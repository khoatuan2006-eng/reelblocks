"""Turns texts into vectors that lie close together when the texts mean the same, whatever the language.

Long-lived: one JSON job per stdin line, one JSON answer per stdout line. Runs on this machine, nothing is sent anywhere.
argv: the folder with model.onnx and tokenizer.json, and how a text is told by its tokens: "mean" or "cls".
      {"id", "texts": [...]}
      {"id", "size": numbers in one vector, "vectors": base64 of float32, one text after the other} or {"id", "error"}
"""
import base64
import json
import os
import sys

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer, Truncation

LONGEST = 256  # tokens
THREADS = 4

folder, pooling = sys.argv[1:3]
tokenizer = Tokenizer.from_file(os.path.join(folder, "tokenizer.json")).compile()
options = ort.SessionOptions()
options.intra_op_num_threads = THREADS
session = ort.InferenceSession(os.path.join(folder, "model.onnx"), options, providers=["CPUExecutionProvider"])
wanted = {i.name for i in session.get_inputs()}


def vectors(texts):
    read = tokenizer.encode_batch(texts, padding=None, truncation=Truncation(LONGEST))
    width = max(len(r.ids) for r in read)
    ids = np.ones((len(read), width), np.int64)  # 1 is the padding of XLM-R, which these models are made from
    mask = np.zeros((len(read), width), np.int64)
    for i, r in enumerate(read):
        ids[i, : len(r.ids)] = r.ids
        mask[i, : len(r.ids)] = 1
    given = {"input_ids": ids, "attention_mask": mask, "token_type_ids": np.zeros_like(ids)}
    states = session.run(None, {k: v for k, v in given.items() if k in wanted})[0]
    told = states[:, 0] if pooling == "cls" else (states * mask[:, :, None]).sum(1) / mask.sum(1, keepdims=True)
    return (told / np.linalg.norm(told, axis=1, keepdims=True)).astype(np.float32)


for line in sys.stdin.buffer:
    job = json.loads(line)
    try:
        found = vectors(job["texts"])
        answer = {"id": job["id"], "size": found.shape[1], "vectors": base64.b64encode(found.tobytes()).decode()}
    except Exception as error:
        answer = {"id": job["id"], "error": f"{type(error).__name__}: {error}"}
    print(json.dumps(answer), flush=True)
