"""
LLM 없이 MCP 서버를 점검하는 스크립트 (mcp 2.x · Client).
tool 목록을 받아오고, tool을 직접 한 번씩 호출해본다.

실행 (backend · server.py 가 켜져 있어야 함):
    python check_mcp.py
    python check_mcp.py http://localhost:8001/mcp   # 주소가 다를 때

주의: create_task · update_task 로 실제 Task가 하나 만들어진다 (backend: npm run reset 으로 초기화)
"""
import asyncio
import json
import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from mcp import Client

load_dotenv(Path(__file__).resolve().parent.parent / "backend" / ".env")
URL = sys.argv[1] if len(sys.argv) > 1 else f"http://localhost:{os.environ.get('MCP_PORT', '8000')}/mcp"


def show(result):
    """tool 결과에서 텍스트만 꺼내 짧게 출력"""
    text = "\n".join(c.text for c in result.content if getattr(c, "text", None))
    mark = "오류" if result.is_error else "OK"
    print(f"  [{mark}] {text[:300]}{'...' if len(text) > 300 else ''}")
    return result


async def main():
    async with Client(URL) as client:          # 2.x: URL 문자열만 넘기면 Streamable HTTP 로 연결
        tools = (await client.list_tools()).tools
        print(f"tool {len(tools)}개 · {URL}")
        for t in tools:
            print(f"- {t.name}: {t.description.splitlines()[0]}")

        print("\nlist_projects")
        show(await client.call_tool("list_projects", {}))
        print("list_tasks (p1)")
        show(await client.call_tool("list_tasks", {"project_id": "p1"}))
        print("search_docs ('로그인')")
        show(await client.call_tool("search_docs", {"query": "로그인"}))
        print("read_doc (p1 · 설계/API.md)")
        show(await client.call_tool("read_doc", {"project_id": "p1", "folder": "설계", "name": "API.md"}))
        print("create_task")
        r = show(await client.call_tool("create_task", {"project_id": "p1", "title": "MCP 점검 Task", "description": "마감 · 금요일"}))
        task_id = (r.structured_content or json.loads(r.content[0].text))["id"]
        print("get_new_tasks")
        show(await client.call_tool("get_new_tasks", {}))
        print("update_task (doing)")
        show(await client.call_tool("update_task", {"task_id": task_id, "status": "doing", "progress": 0.2}))
        print("update_task (없는 id → 오류 확인)")
        show(await client.call_tool("update_task", {"task_id": "nope", "status": "done"}))


if __name__ == "__main__":
    asyncio.run(main())
