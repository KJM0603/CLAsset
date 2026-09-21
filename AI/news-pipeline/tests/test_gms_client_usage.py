import json
import unittest
from unittest.mock import patch

from classet_news.gms_client import GMSClient, GMSResponseError
from classet_news.settings import GMSSettings


class FakeSettings:
    model = "test-model"
    api_key = "test-key"
    chat_completions_url = "https://gms.invalid/v1/chat/completions"


class FakeResponse:
    def __init__(self, payload):
        self._payload = payload
        self.text = json.dumps(payload)

    def json(self):
        return self._payload

    def raise_for_status(self):
        return None


def response_with(content, usage=None):
    payload = {"choices": [{"message": {"content": json.dumps(content)}}]}
    if usage is not None:
        payload["usage"] = usage
    return FakeResponse(payload)


class GMSClientUsageTests(unittest.TestCase):
    def test_default_model_is_gpt_5_nano_and_is_forwarded(self):
        with patch.dict("os.environ", {}, clear=True):
            settings = GMSSettings(api_key="test-key", _env_file=None)
        self.assertEqual(settings.model, "gpt-5-nano")
        with patch("classet_news.gms_client.httpx.post", return_value=response_with({"ok": True})) as post:
            GMSClient(settings).complete_json_with_usage(developer_prompt="p", user_payload={}, output_schema={"type": "object"})
        request = post.call_args.kwargs["json"]
        self.assertEqual(request["model"], "gpt-5-nano")
        self.assertEqual(request["response_format"]["type"], "json_schema")
        for unsupported in ("temperature", "top_p", "logprobs"):
            self.assertNotIn(unsupported, request)

    def test_model_environment_override_is_preserved(self):
        with patch.dict("os.environ", {"GMS_MODEL": "custom-model"}, clear=True):
            settings = GMSSettings(api_key="test-key", _env_file=None)
        self.assertEqual(settings.model, "custom-model")

    def test_usage_is_returned_alongside_the_result(self):
        usage = {"prompt_tokens": 120, "completion_tokens": 30, "total_tokens": 150, "prompt_tokens_details": {"cached_tokens": 40}}
        with patch("classet_news.gms_client.httpx.post", return_value=response_with({"ok": True}, usage)) as post:
            client = GMSClient(FakeSettings())
            result, returned = client.complete_json_with_usage(developer_prompt="p", user_payload={"a": 1}, output_schema={"type": "object"})
        self.assertEqual(result, {"ok": True})
        self.assertEqual(returned, usage)
        self.assertEqual(client.last_usage, usage)
        self.assertNotIn("max_completion_tokens", post.call_args.kwargs["json"])

    def test_usage_is_none_when_provider_omits_it(self):
        with patch("classet_news.gms_client.httpx.post", return_value=response_with({"ok": True})):
            client = GMSClient(FakeSettings())
            result, usage = client.complete_json_with_usage(developer_prompt="p", user_payload={}, output_schema={"type": "object"})
        self.assertEqual(result, {"ok": True})
        self.assertIsNone(usage)
        self.assertIsNone(client.last_usage)

    def test_max_completion_tokens_is_forwarded_in_the_request_body(self):
        with patch("classet_news.gms_client.httpx.post", return_value=response_with({"ok": True}, {"prompt_tokens": 1, "completion_tokens": 1})) as post:
            GMSClient(FakeSettings()).complete_json_with_usage(developer_prompt="p", user_payload={}, output_schema={"type": "object"}, max_completion_tokens=1500)
        self.assertEqual(post.call_args.kwargs["json"]["max_completion_tokens"], 1500)

    def test_reasoning_effort_is_explicit_and_omitted_when_none(self):
        with patch("classet_news.gms_client.httpx.post", return_value=response_with({"ok": True})) as post:
            GMSClient(FakeSettings(), reasoning_effort="minimal").complete_json(developer_prompt="p", user_payload={}, output_schema={"type": "object"})
            self.assertEqual("minimal", post.call_args.kwargs["json"]["reasoning_effort"])
            GMSClient(FakeSettings()).complete_json(developer_prompt="p", user_payload={}, output_schema={"type": "object"})
            self.assertNotIn("reasoning_effort", post.call_args.kwargs["json"])

    def test_complete_json_stays_backward_compatible(self):
        usage = {"prompt_tokens": 5, "completion_tokens": 2}
        with patch("classet_news.gms_client.httpx.post", return_value=response_with({"ok": True}, usage)):
            client = GMSClient(FakeSettings())
            self.assertEqual(client.complete_json(developer_prompt="p", user_payload={}, output_schema={"type": "object"}), {"ok": True})
        self.assertEqual(client.last_usage, usage)

    def test_length_limited_invalid_json_preserves_billed_usage(self):
        usage = {"prompt_tokens": 4380, "completion_tokens": 1500}
        response = FakeResponse({"choices": [{"message": {"content": ""}, "finish_reason": "length"}], "usage": usage})
        with patch("classet_news.gms_client.httpx.post", return_value=response):
            client = GMSClient(FakeSettings())
            with self.assertRaises(GMSResponseError):
                client.complete_json_with_usage(developer_prompt="p", user_payload={}, output_schema={"type": "object"})
        self.assertEqual(client.last_usage, usage)

    def test_invalid_json_without_usage_does_not_reuse_previous_usage(self):
        client = GMSClient(FakeSettings())
        client.last_usage = {"prompt_tokens": 123, "completion_tokens": 456}
        with patch("classet_news.gms_client.httpx.post", return_value=FakeResponse({"choices": [{"message": {"content": ""}}]})):
            with self.assertRaises(GMSResponseError):
                client.complete_json_with_usage(developer_prompt="p", user_payload={}, output_schema={"type": "object"})
        self.assertIsNone(client.last_usage)


if __name__ == "__main__":
    unittest.main()


class GMSResponseErrorDiagnosticsTests(unittest.TestCase):
    def test_refusal_and_truncation_are_classified_without_leaking_headers(self):
        from classet_news.gms_client import GMSResponseError
        refusal_payload = {"choices": [{"finish_reason": "stop", "message": {"content": None, "refusal": "I cannot help."}}], "usage": {"prompt_tokens": 1, "completion_tokens": 1}}
        with patch("classet_news.gms_client.httpx.post", return_value=response_with_raw(refusal_payload)):
            with self.assertRaises(GMSResponseError) as caught:
                GMSClient(FakeSettings()).complete_json_with_usage(developer_prompt="p", user_payload={}, output_schema={"type": "object"})
        self.assertEqual("GMS_REFUSAL", caught.exception.code)
        self.assertEqual("I cannot help.", caught.exception.refusal)
        truncated = {"choices": [{"finish_reason": "length", "message": {"content": '{"partial": tru'}}], "usage": {"prompt_tokens": 1, "completion_tokens": 9}}
        with patch("classet_news.gms_client.httpx.post", return_value=response_with_raw(truncated)):
            with self.assertRaises(GMSResponseError) as caught:
                GMSClient(FakeSettings()).complete_json_with_usage(developer_prompt="p", user_payload={}, output_schema={"type": "object"})
        self.assertEqual("GMS_OUTPUT_TRUNCATED", caught.exception.code)
        self.assertEqual('{"partial": tru', caught.exception.content_preview)

    def test_response_id_is_kept_for_valid_and_unparseable_replies(self):
        ok = {"id": "chatcmpl-ok", "choices": [{"finish_reason": "stop", "message": {"content": '{"a": 1}'}}], "usage": {"prompt_tokens": 1, "completion_tokens": 1}}
        with patch("classet_news.gms_client.httpx.post", return_value=response_with_raw(ok)):
            client = GMSClient(FakeSettings())
            client.complete_json_with_usage(developer_prompt="p", user_payload={}, output_schema={"type": "object"})
        self.assertEqual("chatcmpl-ok", client.last_response_id)
        broken = {"id": "chatcmpl-broken", "choices": [{"finish_reason": "length", "message": {"content": ""}}], "usage": {"prompt_tokens": 1, "completion_tokens": 300}}
        with patch("classet_news.gms_client.httpx.post", return_value=response_with_raw(broken)):
            with self.assertRaises(GMSResponseError):
                client.complete_json_with_usage(developer_prompt="p", user_payload={}, output_schema={"type": "object"})
        self.assertEqual("chatcmpl-broken", client.last_response_id)  # billed reply keeps its id
        self.assertEqual({"prompt_tokens": 1, "completion_tokens": 300}, client.last_usage)
        import httpx
        with patch("classet_news.gms_client.httpx.post", side_effect=httpx.ReadTimeout("slow")):
            with self.assertRaises(GMSResponseError):
                client.complete_json_with_usage(developer_prompt="p", user_payload={}, output_schema={"type": "object"})
        self.assertIsNone(client.last_response_id)  # nothing was read, nothing to reconcile

    def test_transport_errors_are_not_classified_as_invalid_json(self):
        import httpx
        for exc, code in ((httpx.ReadTimeout("slow"), "GMS_TRANSPORT_TIMEOUT"), (httpx.ConnectError("refused"), "GMS_TRANSPORT_ERROR")):
            with patch("classet_news.gms_client.httpx.post", side_effect=exc):
                with self.assertRaises(GMSResponseError) as caught:
                    GMSClient(FakeSettings()).complete_json_with_usage(developer_prompt="p", user_payload={}, output_schema={"type": "object"})
            self.assertEqual(code, caught.exception.code)
            self.assertIsNone(caught.exception.finish_reason)
            self.assertIsNone(caught.exception.content_preview)
            self.assertNotIn("test-key", str(caught.exception))


def response_with_raw(payload):
    class Response:
        text = json.dumps(payload)

        def raise_for_status(self):
            return None

        def json(self):
            return payload
    return Response()
