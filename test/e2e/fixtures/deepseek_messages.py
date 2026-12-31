"""Local, synthetic Messages API streams for the real Harness SDK."""

import json
import uuid


def reply(stream, request, *, tool=None, arguments=None, text="Synthetic response"):
    """Write one local Messages API SSE response to an HTTP handler's wfile."""

    def send(name, **data):
        payload = json.dumps(dict(type=name, **data))
        stream.write(f"event: {name}\ndata: {payload}\n\n".encode())

    send(
        "message_start",
        message=dict(
            id="msg_" + uuid.uuid4().hex,
            type="message",
            role="assistant",
            model=request["model"],
            content=[],
            stop_reason=None,
            stop_sequence=None,
            usage={"input_tokens": 12, "output_tokens": 0},
        ),
    )
    if tool:
        block = dict(type="tool_use", id="tool_" + uuid.uuid4().hex, name=tool, input={})
        delta = dict(type="input_json_delta", partial_json=json.dumps(arguments or {}))
    else:
        block = dict(type="text", text="")
        delta = dict(type="text_delta", text=text)
    send("content_block_start", index=0, content_block=block)
    send("content_block_delta", index=0, delta=delta)
    send("content_block_stop", index=0)
    send(
        "message_delta",
        delta=dict(stop_reason="tool_use" if tool else "end_turn", stop_sequence=None),
        usage={"output_tokens": 3},
    )
    send("message_stop")
