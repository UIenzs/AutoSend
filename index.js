import { getContext } from '../../../../scripts/st-context.js';

const 设置键名 = 'auto_send'; // 在扩展设置里的保存名称
const 悬浮按钮文字 = '顺序发送';

jQuery(() => {
    const { extensionSettings, saveSettingsDebounced, executeSlashCommandsWithOptions, stopGeneration } = getContext();

    extensionSettings[设置键名] = extensionSettings[设置键名] ?? {};
    const 设置 = extensionSettings[设置键名];
    设置.items = 设置.items ?? ['']; // 要按顺序发送的话，数组里每一项是一句

    let sending = false; // 是否正在按顺序发送
    let sentCount = 0; // 本次已发送的句数
    let total = 0; // 本次要发送的总句数
    let currentIndex = -1; // 正在发送的是第几句，从 0 开始；-1 表示没有在发送
    let currentRun = 0; // 第几次点击开始发送

    $('head').append(`<style>
        #auto_send_fab {
            position: fixed; right: 8px; bottom: 25%; z-index: 99999;
            padding: 10px 8px; border-radius: 16px;
            background: var(--SmartThemeQuoteColor, #6d37a8); color: #fff;
            font-size: 13px; font-weight: 600; text-align: center; line-height: 1.3;
            box-shadow: 0 2px 8px rgba(0, 0, 0, .4); cursor: pointer; user-select: none;
        }
        #auto_send_overlay {
            position: fixed; inset: 0; z-index: 100000; box-sizing: border-box; padding: 12px;
            display: flex; align-items: center; justify-content: center;
            background: rgba(0, 0, 0, .6);
        }
        #auto_send_overlay[hidden] { display: none; }
        #auto_send_dialog {
            display: flex; flex-direction: column; gap: 10px; box-sizing: border-box; padding: 14px;
            width: 100%; max-width: 560px; max-height: 100%;
            border: 1px solid var(--SmartThemeBorderColor, #555); border-radius: 14px;
            background: var(--SmartThemeBlurTintColor, #2b2b2b); color: var(--SmartThemeBodyColor, #ddd);
            font-size: 15px;
        }
        #auto_send_header { display: flex; align-items: center; justify-content: space-between; font-size: 17px; }
        #auto_send_header .menu_button { margin: 0; padding: 5px 12px; }
        #auto_send_progress { margin-right: 10px; font-size: 14px; color: var(--SmartThemeEmColor, #aaa); }
        #auto_send_progressbar { height: 6px; border-radius: 3px; overflow: hidden; background: rgba(128, 128, 128, .3); }
        #auto_send_progressfill { height: 100%; width: 0; border-radius: 3px; background: var(--SmartThemeQuoteColor, #6d37a8); }
        #auto_send_list {
            flex: 1; min-height: 100px; overflow-y: auto;
            display: flex; flex-direction: column; gap: 8px;
        }
        .auto_send_item {
            display: flex; align-items: flex-start; gap: 6px; box-sizing: border-box; padding: 8px;
            border: 1px solid var(--SmartThemeBorderColor, #555); border-radius: 10px;
        }
        .auto_send_item.auto_send_active {
            border-color: var(--SmartThemeQuoteColor, #6d37a8);
            background: rgba(109, 55, 168, .18);
        }
        .auto_send_num { min-width: 22px; padding-top: 8px; text-align: center; font-weight: 600; color: var(--SmartThemeEmColor, #aaa); }
        .auto_send_text {
            flex: 1; min-width: 0; box-sizing: border-box; min-height: 64px; padding: 8px;
            border: 1px solid var(--SmartThemeBorderColor, #555); border-radius: 8px;
            background: rgba(128, 128, 128, .12); color: inherit; font: inherit; line-height: 1.5;
            resize: none; outline: none;
        }
        .auto_send_text:focus { border-color: var(--SmartThemeQuoteColor, #6d37a8); }
        .auto_send_ops { display: flex; flex-direction: column; gap: 4px; }
        .auto_send_ops div {
            box-sizing: border-box; min-width: 48px; padding: 4px 6px; border-radius: 6px; text-align: center;
            border: 1px solid var(--SmartThemeBorderColor, #555); font-size: 12px; cursor: pointer; user-select: none;
        }
        .auto_send_ops div:active { background: rgba(128, 128, 128, .25); }
        #auto_send_controls { display: flex; gap: 8px; }
        #auto_send_controls .menu_button { flex: 1; margin: 0; padding: 10px; text-align: center; }
        #auto_send_controls .menu_button.disabled { opacity: .5; pointer-events: none; }
        #auto_send_status { min-height: 1.5em; font-size: 14px; color: var(--SmartThemeEmColor, #aaa); }
    </style>`);

    const 面板 = $(`<div id="auto_send_overlay" hidden>
        <div id="auto_send_dialog">
            <div id="auto_send_header">
                <b>顺序自动发送</b>
                <span>
                    <span id="auto_send_progress"></span><div class="menu_button" id="auto_send_close">关闭</div>
                </span>
            </div>
            <div id="auto_send_progressbar"><div id="auto_send_progressfill"></div></div>
            <div id="auto_send_list"></div>
            <div class="menu_button" id="auto_send_add">＋ 添加一句</div>
            <div id="auto_send_controls">
                <div class="menu_button" id="auto_send_start">开始发送</div>
                <div class="menu_button" id="auto_send_stop">停止</div>
            </div>
            <div id="auto_send_status"></div>
        </div>
    </div>`);
    const 悬浮按钮 = $(`<div id="auto_send_fab">${悬浮按钮文字}</div>`);
    $('body').append(悬浮按钮, 面板);

    // 在扩展设置里也放一个打开按钮，防止悬浮按钮被别的东西挡住
    $('#extensions_settings').append(`<div class="menu_button" id="auto_send_open">打开顺序自动发送面板</div>`);

    function showStatus(text) {
        面板.find('#auto_send_status').text(text);
    }

    function 要发送的话() {
        return 设置.items.map(item => String(item ?? '').trim()).filter(item => item !== '');
    }

    function renderList() {
        const list = 面板.find('#auto_send_list');
        list.empty();
        设置.items.forEach((text, index) => {
            const item = $(`<div class="auto_send_item">
                <div class="auto_send_num">${index + 1}</div>
                <textarea class="auto_send_text" placeholder="在这里写第 ${index + 1} 句要发送的话"></textarea>
                <div class="auto_send_ops">
                    <div class="auto_send_up">上移</div>
                    <div class="auto_send_down">下移</div>
                    <div class="auto_send_del">删除</div>
                </div>
            </div>`);

            // 输入时只保存内容并调整输入框高度，不重新生成列表，否则会丢失输入焦点
            item.find('textarea').val(text).on('input', function () {
                设置.items[index] = this.value;
                this.style.height = 'auto';
                this.style.height = `${this.scrollHeight}px`;
                saveSettingsDebounced();
            });

            item.find('.auto_send_up').on('click', () => moveItem(index, -1));
            item.find('.auto_send_down').on('click', () => moveItem(index, 1));
            item.find('.auto_send_del').on('click', () => {
                设置.items.splice(index, 1);
                saveSettingsDebounced();
                renderList();
            });

            list.append(item);
        });
        updateView();
    }

    function moveItem(index, step) {
        const target = index + step;
        if (target < 0 || target >= 设置.items.length) return;
        [设置.items[index], 设置.items[target]] = [设置.items[target], 设置.items[index]];
        saveSettingsDebounced();
        renderList();
    }

    function updateView() {
        const progressText = total > 0 ? `${sentCount} / ${total}` : `${设置.items.length} 句`;
        面板.find('#auto_send_progress').text(progressText);
        面板.find('#auto_send_progressfill').css('width', total > 0 ? `${sentCount / total * 100}%` : '0');
        面板.find('#auto_send_start').toggleClass('disabled', sending);
        面板.find('#auto_send_stop').toggleClass('disabled', !sending);
        面板.find('.auto_send_item').removeClass('auto_send_active').eq(currentIndex).addClass('auto_send_active');
        悬浮按钮.text(sending ? `发送中 ${sentCount}/${total}` : 悬浮按钮文字);
    }

    async function start() {
        const lines = 要发送的话();
        if (lines.length === 0) {
            showStatus('请先写好要发送的话');
            return;
        }

        sending = true;
        sentCount = 0;
        total = lines.length;
        currentIndex = -1;
        const myRun = ++currentRun; // 用来区分本次发送和之前被停止的那一次
        let failed = false;
        updateView();
        try {
            for (let i = 0; i < lines.length; i++) {
                if (myRun !== currentRun) break; // 点击停止后退出
                currentIndex = i;
                showStatus(`正在发送第 ${i + 1} 句，等这一句的回复结束`);
                updateView();
                // 双引号加倍，避免话里的引号被当成参数边界
                await executeSlashCommandsWithOptions(`/send "${lines[i].replace(/"/g, '""')}" | /trigger await=true`);
                sentCount++;
            }
        } catch (error) {
            failed = true;
            console.error('[顺序自动发送] 发送中断', error);
        }

        if (myRun !== currentRun) return; // 已经被停止，提示由“停止”按钮显示
        sending = false;
        currentIndex = -1;
        updateView();
        showStatus(failed ? `发送中断，已发送 ${sentCount} 句，请查看浏览器控制台` : `已全部发完，共 ${sentCount} 句`);
    }

    function stop() {
        currentRun++; // 让旧的一轮循环退出
        sending = false;
        currentIndex = -1;
        showStatus(`已停止，已完成 ${sentCount} 句`);
        updateView();
        stopGeneration(); // 中断当前这一轮回复，不必等它写完
    }

    function openPanel(open) {
        面板.prop('hidden', !open);
    }

    悬浮按钮.on('click', () => openPanel(true));
    面板.find('#auto_send_close').on('click', () => openPanel(false));
    面板.find('#auto_send_add').on('click', () => {
        设置.items.push('');
        saveSettingsDebounced();
        renderList();
        面板.find('#auto_send_list').find('textarea').last().trigger('focus');
    });
    面板.find('#auto_send_start').on('click', () => {
        if (!sending) start();
    });
    面板.find('#auto_send_stop').on('click', () => {
        if (sending) stop();
    });
    $('#extensions_settings').off('click', '#auto_send_open').on('click', '#auto_send_open', () => openPanel(true));

    renderList();
});
