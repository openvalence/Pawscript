"""gpu.half: the number format the big models run in."""
import types

import pytest


def test_the_number_format_follows_the_card():
    """paw-jdxv0: bf16 only where the card has it (torch says yes to an emulated one too), fp16 on an RTX 20 / Quadro RTX, fp32 on a GTX 16."""
    torch = pytest.importorskip("torch")
    from pawtrack import gpu
    for name, native, want in (("NVIDIA GeForce RTX 4090", True, torch.bfloat16), ("AMD Radeon RX 9070 XT", True, torch.bfloat16),
                               ("Quadro RTX 5000", False, torch.float16), ("NVIDIA GeForce RTX 2060", False, torch.float16),
                               ("NVIDIA GeForce GTX 1660 Ti", False, torch.float32)):
        cuda = types.SimpleNamespace(is_available=lambda: True, get_device_name=lambda name=name: name,
                                     is_bf16_supported=lambda including_emulation=True, native=native: native or including_emulation)
        t = types.SimpleNamespace(cuda=cuda, bfloat16=torch.bfloat16, float16=torch.float16, float32=torch.float32,
                                  autocast=lambda dev, dtype, enabled: (dtype, enabled))
        assert gpu.half(t) is want, name
        assert gpu.autocast(t) == (want, want is not torch.float32), name
