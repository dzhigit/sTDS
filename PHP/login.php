<?php

$pass=@rr('pass');
$alogin=@rr('login');
$pwd=FormSecure(@$_COOKIE['pwd']);
$loginok=false;
$mess="";
if($pwd){
  if($pwd==md5(md5($password.$login))){
    $loginok=true;
    $noform=true;
  }else{
    $loginok=false;
    $noform=false;
  }
}
if($pass){
  if($pass==$password && strtolower($login) == strtolower($alogin)){
    $loginok=true;
    $noform=true;
    setcookie('pwd', md5(md5($pass.$alogin)), time()+60*60*8);
  }else{
    $loginok=false;
    $noform=false;
    $mess="Error!!! Wrong login/password!!! <br>";
  }
}
if(!$loginok){
  if(!defined('HIDDEN_ENTER')){
    header('HTTP/1.1 403 Forbidden');
    die("<h1>403 Forbidden</h1>");
  }else{
    echo $mess;
    ?>
<form name="" action="index.php" method="post">
<table>
<tr>
<td>
Login:
</td>
<td>
<input name="login" type="text" value="">
</td>
</tr>
<tr>
<td>
Password:
</td>
<td>
<input name="pass" type="password" value="">
</td>
</table>
<input type="submit" value="Send"></form>
<?php
    exit();
  }
}
?>