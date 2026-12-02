"""'AI 프롬프트 수정': 작업별 작성 규칙 저장·되돌리기 · 프롬프트 반영 · 출력 형식 고정 (유료 API는 부르지 않는다)"""

import time

from app.features.malmoa.schemas.jobs import JobStatus
from app.features.malmoa.services import llm
from app.features.malmoa.services.file_store import (
    minutes_note_key,
    minutes_prompt_key,
    put_json,
    put_text,
)
from app.features.malmoa.services.minutes import DEFAULT_RULES
from app.features.malmoa.store import JobStore
from features.malmoa.conftest import auth, files, register
from features.malmoa.test_llm_settings import KEY, _save, _transcribed_job


def _start(client, token, job_id, **body):
    return client.post(
        f"/api/jobs/{job_id}/minutes?force=true", json=body or None, headers=auth(token)
    )


def _wait_done(job_id: str) -> None:
    for _ in range(100):
        job = JobStore().get(job_id)
        if job.task is None and job.status in (JobStatus.COMPLETED, JobStatus.FAILED):
            return
        time.sleep(0.05)
    raise AssertionError("작업자가 회의록을 끝내지 않았습니다")


def test_prompt_defaults_then_saved_and_reset(client, monkeypatch):
    token = register(client)
    _save(client, token, apiKey=KEY)
    job_id = _transcribed_job(client, token)
    prompts = []

    def fake(cfg, system, prompt):
        prompts.append(prompt)
        return llm.Reply('{"title": "회의"}', 10, 5)

    monkeypatch.setattr(llm, "complete_json", fake)

    res = client.get(f"/api/jobs/{job_id}/minutes/prompt", headers=auth(token))
    assert res.status_code == 200, res.text
    body = res.json()
    assert (
        body["custom"] is False
        and body["rules"] == body["defaultRules"] == DEFAULT_RULES
    )
    assert "JSON" not in body["rules"]  # 출력 형식은 고칠 수 없게 따로 붙는다

    # 고친 규칙으로 시작 → 저장되고, 이전 규칙으로 만든 구간 메모는 버린다
    put_json(files(), minutes_note_key(job_id, 0), {"summary": "예전"})
    assert (
        _start(client, token, job_id, rules="- 결정 사항은 표로 정리한다.").status_code
        == 202
    )
    assert not files().exists(minutes_note_key(job_id, 0))
    body = client.get(f"/api/jobs/{job_id}/minutes/prompt", headers=auth(token)).json()
    assert body["custom"] is True and body["rules"] == "- 결정 사항은 표로 정리한다."

    # 실제 호출 프롬프트에 고친 규칙 + 고정 출력 지시가 들어간다
    _wait_done(job_id)
    assert JobStore().get(job_id).status == JobStatus.COMPLETED
    assert "결정 사항은 표로 정리한다" in prompts[-1]
    assert "원문에 없는 사실" not in prompts[-1]
    assert (
        "JSON 객체 하나만 출력한다" in prompts[-1] and '"action_items"' in prompts[-1]
    )

    # 처리 중에는 규칙을 바꿀 수 없다
    JobStore().update(job_id, status=JobStatus.SUMMARIZING)
    assert _start(client, token, job_id, rules="- 다른 규칙").status_code == 409
    assert files().exists(minutes_prompt_key(job_id))
    JobStore().update(job_id, status=JobStatus.COMPLETED)

    # 기본 규칙과 같은 값을 보내면 기본으로 되돌린다
    assert _start(client, token, job_id, rules=DEFAULT_RULES + "\n").status_code == 202
    assert not files().exists(minutes_prompt_key(job_id))
    _wait_done(job_id)
    assert "원문에 없는 사실" in prompts[-1]


def test_start_without_body_keeps_saved_rules(client, monkeypatch):
    monkeypatch.setattr(
        llm,
        "complete_json",
        lambda cfg, system, prompt: llm.Reply('{"title": "회의"}', 1, 1),
    )
    token = register(client)
    _save(client, token, apiKey=KEY)
    job_id = _transcribed_job(client, token)
    put_text(files(), minutes_prompt_key(job_id), "- 내 규칙")
    assert (
        _start(client, token, job_id).status_code == 202
    )  # 다시 시도: 저장된 규칙 그대로
    assert files().exists(minutes_prompt_key(job_id))
    _wait_done(job_id)

    other = register(client)  # 남의 작업 규칙은 볼 수 없다
    assert (
        client.get(
            f"/api/jobs/{job_id}/minutes/prompt", headers=auth(other)
        ).status_code
        == 404
    )


def test_rules_length_limit(client, monkeypatch):
    monkeypatch.setattr(
        llm,
        "complete_json",
        lambda cfg, system, prompt: llm.Reply('{"title": "회의"}', 1, 1),
    )
    token = register(client)
    _save(client, token, apiKey=KEY)
    job_id = _transcribed_job(client, token)
    assert _start(client, token, job_id, rules="가" * 4001).status_code == 422
