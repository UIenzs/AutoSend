import { getContext } from '../../../../scripts/st-context.js';

const 设置键名 = 'auto_send'; // 在扩展设置里的保存名称

jQuery(() => {
    const { extensionSettings, saveSettingsDebounced, executeSlashCommandsWithOptions, stopGeneration } = getContext();

    extensionSettings[设置键名] = extensionSettings[设置键名] ?? {};
    const 设置 = extensionSettings[设置键名];
    设置.lines = 设置.lines ?? ''; // 提前编辑好的内容，每行一句话

    let sending = false; // 是否正在按顺序发送
    let sentCount = 0; // 本次已发送的条数
    let currentRun = 0; // 第几次点击开始发送

    const panel = $(`
        <div class="inline-drawer">
            <div class="inline-drawer-toggle inline-drawer-header">
                <b>顺序自动发送</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <label>每行写一句，按从上到下的顺序发送，发完一轮回复再发下一句</label>
                <textarea class="text_pole textarea_compact" rows="10" placeholder="在这里编辑要发送的话"></textarea>
                <div class="flex-container flexGap5">
                    <div class="menu_button" id="auto_send_start">开始发送</div>
                    <div class="menu_button" id="auto_send_stop">停止</div>
                </div>
                <span id="auto_send_status"></span>
            </div>
        </div>`);

    panel.find('textarea')
        .val(设置.lines)
        .on('input', function () {
            设置.lines = this.value;
            saveSettingsDebounced();
        });

    function showStatus(text) {
        panel.find('#auto_send_status').text(text);
    }

    function updateButtons() {
        panel.find('#auto_send_start').toggleClass('disabled', sending);
    }

    async function start() {
        const lines = 设置.lines.split('\n').map(line => line.trim()).filter(line => line !== '');
        if (lines.length === 0) {
            showStatus('请先在上面写好要发送的话');
            return;
        }

        sending = true;
        sentCount = 0;
        const myRun = ++currentRun; // 用来区分本次发送和之前被停止的那一次
        updateButtons();
        let failed = false;
        try {
            for (const line of lines) {
                if (myRun !== currentRun) break; // 点击停止后退出
                showStatus(`正在发送第 ${sentCount + 1} 句，共 ${lines.length} 句`);
                // 双引号加倍，避免话里的引号被当成参数边界
                await executeSlashCommandsWithOptions(`/send "${line.replace(/"/g, '""')}" | /trigger await=true`);
                sentCount++;
            }
        } catch (error) {
            failed = true;
            console.error('[顺序自动发送] 发送中断', error);
        }

        if (myRun !== currentRun) return; // 已经被新一轮发送接替，不再更新提示
        sending = false;
        updateButtons();
        if (failed) {
            showStatus(`发送中断，已发送 ${sentCount} 句，请查看浏览器控制台`);
        } else {
            showStatus(`已全部发完，共 ${sentCount} 句`);
        }
    }

    panel.find('#auto_send_start').on('click', () => {
        if (!sending) start();
    });

    panel.find('#auto_send_stop').on('click', () => {
        if (!sending) return;
        currentRun++; // 让旧的一轮循环退出
        sending = false;
        showStatus('已停止');
        updateButtons();
        stopGeneration(); // 中断当前这一轮回复，不必等它写完
    });

    $('#extensions_settings').append(panel);
});
