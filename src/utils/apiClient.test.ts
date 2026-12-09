import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ApiClientError,
  extractApiErrorInfo,
  parseErrorResponse,
} from './apiClient.ts';

test('extractApiErrorInfo unwraps Vercel nested error objects without [object Object]', () => {
  const vercelNotFound = extractApiErrorInfo(
    { error: { code: 'NOT_FOUND', message: 'The page could not be found.' } },
    404,
  );
  assert.equal(vercelNotFound.code, 'NOT_FOUND');
  assert.doesNotMatch(vercelNotFound.message, /\[object Object\]/);
  assert.match(vercelNotFound.message, /404/);

  const vercelInvocationErr = extractApiErrorInfo(
    {
      error: {
        code: 'FUNCTION_INVOCATION_FAILED',
        message: 'A server error has occurred',
      },
    },
    500,
  );
  assert.equal(vercelInvocationErr.code, 'FUNCTION_INVOCATION_FAILED');
  assert.equal(vercelInvocationErr.message, 'A server error has occurred');

  const codeOnlyObj = extractApiErrorInfo(
    { error: { code: 'BODY_NOT_A_STRING_FROM_FUNCTION' } },
    502,
  );
  assert.equal(codeOnlyObj.code, 'BODY_NOT_A_STRING_FROM_FUNCTION');
  assert.doesNotMatch(codeOnlyObj.message, /\[object Object\]/);
});

test('ApiClientError constructor guards against [object Object] strings', () => {
  const err = new ApiClientError('[object Object]', 500);
  assert.equal(err.message, 'Request failed (500). Try again.');
});

test('parseErrorResponse handles nested JSON errors, HTML 404/504 pages, and plain strings', async () => {
  const nestedJsonRes = new Response(
    JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not found' } }),
    { status: 404, headers: { 'content-type': 'application/json' } },
  );
  const parsedNested = await parseErrorResponse(nestedJsonRes);
  assert.equal(parsedNested.status, 404);
  assert.equal(parsedNested.code, 'NOT_FOUND');
  assert.doesNotMatch(parsedNested.message, /\[object Object\]/);

  const html404 = new Response('<!doctype html><html><body>404</body></html>', {
    status: 404,
    headers: { 'content-type': 'text/html' },
  });
  const parsedHtml = await parseErrorResponse(html404);
  assert.equal(parsedHtml.status, 404);
  assert.match(parsedHtml.message, /404/);

  const stringJson = new Response(
    JSON.stringify({ error: "Couldn't read that page.", code: 'LINK_FETCH_FAILED' }),
    { status: 422, headers: { 'content-type': 'application/json' } },
  );
  const parsedStr = await parseErrorResponse(stringJson);
  assert.equal(parsedStr.status, 422);
  assert.equal(parsedStr.code, 'LINK_FETCH_FAILED');
  assert.equal(parsedStr.message, "Couldn't read that page.");
});
