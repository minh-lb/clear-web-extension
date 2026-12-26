import {render} from 'preact';
import {App} from '../../ui/app';
import '../../style.css';
render(<App popup={false}/>,document.getElementById('app')!);
